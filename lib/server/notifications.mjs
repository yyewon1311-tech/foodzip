import { verifyPushSubscription } from './push-identity.mjs';
// OneSignal REST transport. No message is sent until the user explicitly enables
// notifications or requests a test. The demo never calls these functions.
export function kstParts(now = new Date()) {
  const local = new Date(new Date(now).getTime() + 9 * 3600000);
  return { day: local.toISOString().slice(0, 10), weekday: local.getUTCDay(), time: local.toISOString().slice(11, 16) };
}
export function validSchedule(input) {
  return input && typeof input.enabled === 'boolean' && Array.isArray(input.days)
    && (!input.enabled || input.days.length > 0) && input.days.length <= 7
    && input.days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)
    && new Set(input.days).size === input.days.length
    && ((!input.enabled && input.time === '') || /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time));
}
export async function sendPush(env, { subscriptionId, origin, day, idempotencyKey, test = false }, fetcher = fetch) {
  if (!env.ONESIGNAL_APP_ID || !env.ONESIGNAL_REST_API_KEY) throw new Error('PUSH_NOT_CONFIGURED');
  const response = await fetcher('https://api.onesignal.com/notifications?c=push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Key ${env.ONESIGNAL_REST_API_KEY}` },
    body: JSON.stringify({
      app_id: env.ONESIGNAL_APP_ID, target_channel: 'push', include_subscription_ids: [subscriptionId],
      headings: { en: '한끼의 여유', ko: '한끼의 여유' },
      contents: { en: test ? '테스트 알림이에요. 눌러서 오늘 추천을 확인하세요.' : '점심시간이에요. 오늘의 조건에 맞는 한 끼를 찾아보세요.', ko: test ? '테스트 알림이에요. 눌러서 오늘 추천을 확인하세요.' : '점심시간이에요. 오늘의 조건에 맞는 한 끼를 찾아보세요.' },
      url: `${origin}/?from=notification&date=${day}`,
      data: { date: day, test }, idempotency_key: idempotencyKey,
      ttl: 3600, web_push_topic: `lunch-${day}`,
    }),
    signal: AbortSignal.timeout(12000),
  });
  // Never forward upstream messages that may contain identifiers or secrets.
  if (!response.ok) throw new Error(response.status >= 500 || response.status === 429 ? 'PUSH_RETRY' : 'PUSH_REJECTED');
  const result = await response.json();
  if (!result.id) throw new Error('NO_SUBSCRIBERS');
  return { id: String(result.id) };
}

export async function saveSchedule(db, owner, input, now = new Date()) {
  if (!validSchedule(input)) throw new Error('INVALID_SCHEDULE');
  const stamp = new Date(now).toISOString();
  // There is exactly one current schedule per owner; editing replaces it.
  const result = await db.prepare(`INSERT INTO schedules (owner,enabled,days,time,subscription_id,revision,updated_at)
    VALUES (?,?,?,?,?,1,?) ON CONFLICT(owner) DO UPDATE SET
    enabled=excluded.enabled,days=excluded.days,time=excluded.time,
    subscription_id=COALESCE(excluded.subscription_id,schedules.subscription_id),
    revision=schedules.revision+1,updated_at=excluded.updated_at RETURNING *`)
    .bind(owner, input.enabled ? 1 : 0, JSON.stringify(input.days), input.time, input.subscriptionId || null, stamp).first();
  // Retiming retains the same provider idempotency key, even if an earlier
  // response was lost. A confirmed/accepted send is never reactivated.
  await db.prepare("UPDATE deliveries SET status=?,revision=?,lease_until=0,updated_at=? WHERE owner=? AND status IN ('pending','checking','cancelled','failed') AND revision<>?")
    .bind(input.enabled ? 'pending' : 'cancelled', result.revision, stamp, owner, result.revision).run();
  return result;
}

export async function dispatchNotifications(db, env, origin, now = new Date(), fetcher = fetch) {
  const stamp = new Date(now).toISOString();
  const { day, weekday, time } = kstParts(now);
  await db.prepare("INSERT INTO integration_state(name,value) VALUES('scheduler_heartbeat',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").bind(stamp).run();
  if (!env.ONESIGNAL_APP_ID || !env.ONESIGNAL_REST_API_KEY) return { accepted: 0, checking: 0, skipped: 'PUSH_NOT_CONFIGURED' };
  const { results: schedules } = await db.prepare('SELECT * FROM schedules WHERE enabled=1 AND time=? AND subscription_id IS NOT NULL').bind(time).all();
  for (const schedule of schedules) {
    if (!JSON.parse(schedule.days).includes(weekday)) continue;
    // A stable owner/day key prevents duplicate sends after time edits that day.
    await db.prepare(`INSERT OR IGNORE INTO deliveries(id,owner,day,revision,idempotency_key,status,lease_until,updated_at)
      VALUES(?,?,?,?,?,'pending',0,?)`).bind(`${schedule.owner}:${day}`, schedule.owner, day, schedule.revision, crypto.randomUUID(), stamp).run();
  }
  const { results: attempts } = await db.prepare(`SELECT d.*,s.subscription_id,s.enabled,s.days,s.time,s.revision AS current_revision
    FROM deliveries d JOIN schedules s ON s.owner=d.owner
    WHERE d.day=? AND d.status IN ('pending','checking','sending') AND d.lease_until<=?`).bind(day, new Date(now).getTime()).all();
  let accepted = 0, checking = 0;
  for (const attempt of attempts) {
    if (!attempt.enabled || attempt.revision !== attempt.current_revision) {
      await db.prepare("UPDATE deliveries SET status='cancelled',updated_at=? WHERE id=?").bind(stamp, attempt.id).run();
      continue;
    }
    // A retimed uncertain attempt must not send at the old time.
    if (attempt.time > time || !JSON.parse(attempt.days).includes(weekday)) continue;
    const lease = await db.prepare(`UPDATE deliveries SET status='sending',lease_until=?,updated_at=?
      WHERE id=? AND status IN ('pending','checking','sending') AND lease_until<=?
      AND EXISTS(SELECT 1 FROM schedules s WHERE s.owner=deliveries.owner AND s.enabled=1 AND s.revision=deliveries.revision)
      RETURNING id`)
      .bind(new Date(now).getTime() + 60000, stamp, attempt.id, new Date(now).getTime()).first();
    if (!lease) continue;
    try {
      await verifyPushSubscription(env,attempt.subscription_id,attempt.owner,fetcher);
      // Provider idempotency also prevents duplication if a response was lost.
      const result = await sendPush(env, { subscriptionId: attempt.subscription_id, origin, day, idempotencyKey: attempt.idempotency_key }, fetcher);
      await db.prepare("UPDATE deliveries SET status='accepted',provider_id=?,updated_at=? WHERE id=?").bind(result.id, stamp, attempt.id).run();
      accepted++;
    } catch (error) {
      const permanent = ['PUSH_REJECTED','NO_SUBSCRIBERS'].includes(error.message);
      await db.prepare('UPDATE deliveries SET status=?,updated_at=? WHERE id=?').bind(permanent ? 'failed' : 'checking', stamp, attempt.id).run();
      if (!permanent) checking++;
    }
  }
  return { accepted, checking };
}
