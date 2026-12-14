import i18n from '../../i18n';

export type DoorAction = 'OPEN' | 'CLOSE';

export type DoorCommandStatus = {
  command_id: string;
  acked: boolean;
  ack_status: string | null;
  ack_reason: string | null;
  latency_ms: number | null;
};

const BASE = '/syncdrive-api/psd-control/door-command';

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as (T & { message?: string | string[] }) | null;
  if (!response.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(i18n.t('common.listSeparator')) : body?.message;
    throw new Error(message || `HTTP ${response.status}`);
  }
  return body as T;
}

/** 送出車門門控（DOOR_CONTROL），回傳指令編號 */
export async function sendDoorCommand(vehicleCode: string, doorAction: DoorAction, doorId: string): Promise<string> {
  const response = await fetch(BASE, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ vehicle_code: vehicleCode, door_action: doorAction, door_id: doorId }),
  });
  return (await readJson<{ command_id: string }>(response)).command_id;
}

/** 每 300 ms 查一次，最多等 timeoutMs；逾時回 null */
export async function waitDoorCommandAck(commandId: string, timeoutMs = 5000): Promise<DoorCommandStatus | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await readJson<DoorCommandStatus>(
      await fetch(`${BASE}/${encodeURIComponent(commandId)}`, { credentials: 'include' }),
    );
    if (status.acked) return status;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return null;
}
