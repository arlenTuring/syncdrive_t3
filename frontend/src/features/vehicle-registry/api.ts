import i18n from '../../i18n';
import { resolveBrowserApiBaseUrl } from '../../lib/browserApiBase';

export type IntegrationInfo = {
  vehicleCode: string;
  mqtt: { host: string | null; port: number; tls: true; mutualTls: true };
  apiBaseUrl: string | null;
  credentialEndpoint: string;
  wikiUrl: string;
  publishTopics: string[];
  subscribeTopics: string[];
  readiness: 'READY' | 'CONFIG_REQUIRED';
};
export type VehicleRegistration = {
  id: string; vehicleCode?: string; displayName: string; initialMileageKm: number;
  connectionStatus?: 'ONLINE' | 'OFFLINE' | 'NO_DATA'; serviceEnabled: boolean;
  createdAt: number; updatedAt: number | null; version: number; integration?: IntegrationInfo;
};
export type RegistryResponse = { items: VehicleRegistration[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
export type RegistryQuery = { keyword: string; page: number; pageSize: number; sortBy: 'name'|'mileage'|'connection'|'service'|'createdAt'; sortDirection: 'asc'|'desc' };

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${resolveBrowserApiBaseUrl()}${path}`, {
    ...init, credentials: 'include', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...init.headers },
  });
  const body = await response.json().catch(() => null) as { message?: string|string[] } | null;
  if (!response.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(i18n.t('common.listSeparator')) : body?.message;
    throw new Error(message || `API ${response.status}`);
  }
  return body as T;
}
const query = (value: RegistryQuery) => new URLSearchParams(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, String(item)]))).toString();
export const fetchRegistry = (value: RegistryQuery) => request<RegistryResponse>(`/syncdrive-api/vehicles/registry?${query(value)}`);
export const fetchVehicleRegistration = (id: string) => request<VehicleRegistration>(`/syncdrive-api/vehicles/registry/${encodeURIComponent(id)}`);
export const checkVehicleIdentity = (value: string) => request<{ available: boolean }>(`/syncdrive-api/vehicles/registry/identity-availability?value=${encodeURIComponent(value)}`);
export const createVehicleRegistration = (body: { displayName: string; initialMileageKm: number }) => request<VehicleRegistration>('/syncdrive-api/vehicles/registry', { method: 'POST', body: JSON.stringify(body) });
export const updateVehicleRegistration = (id: string, body: { displayName: string; initialMileageKm: number; expectedVersion: number }) => request<VehicleRegistration>(`/syncdrive-api/vehicles/registry/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
export const updateVehicleService = (id: string, body: { serviceEnabled: boolean; expectedVersion: number }) => request<VehicleRegistration>(`/syncdrive-api/vehicles/registry/${encodeURIComponent(id)}/service`, { method: 'PATCH', body: JSON.stringify(body) });
export const removeVehicleRegistration = (id: string) => request<{ vehicleCode: string; displayName: string }>(`/syncdrive-api/vehicles/registry/${encodeURIComponent(id)}`, { method: 'DELETE' });

export function integrationText(info: IntegrationInfo) {
  const notConfigured = i18n.t('vehicleRegistry.integration.notConfigured');
  return [
    i18n.t('vehicleRegistry.integration.identityLine', { code: info.vehicleCode }),
    i18n.t('vehicleRegistry.integration.mqttLine', {
      value: info.mqtt.host ? `mqtts://${info.mqtt.host}:${info.mqtt.port}` : notConfigured,
    }),
    i18n.t('vehicleRegistry.integration.tlsLine'),
    i18n.t('vehicleRegistry.integration.restLine', { value: info.apiBaseUrl ?? notConfigured }),
    i18n.t('vehicleRegistry.integration.credentialLine', { endpoint: info.credentialEndpoint }),
    `${i18n.t('vehicleRegistry.integration.publishLine')}\n${info.publishTopics.join('\n')}`,
    `${i18n.t('vehicleRegistry.integration.subscribeLine')}\n${info.subscribeTopics.join('\n')}`,
    i18n.t('vehicleRegistry.integration.wikiLine', { url: info.wikiUrl }),
  ].join('\n');
}
