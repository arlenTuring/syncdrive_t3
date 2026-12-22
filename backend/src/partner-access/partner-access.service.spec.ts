import { PartnerAccessService } from './partner-access.service';

describe('PartnerAccessService', () => {
  it('preserves an exact registered identity containing a hyphen when issuing credentials', async () => {
    const keys = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      delete: jest.fn(),
    };
    const vehicles = {
      find: jest.fn().mockResolvedValue([{ vehicleCode: 'PMS-20' }]),
    };
    const config = {
      get: jest.fn((key: string, fallback: string) => ({
        EXTERNAL_AUTH_USER: 'partner',
        EXTERNAL_AUTH_PASSWORD: 'secret',
        MQTT_VEHICLE_CODES: '',
      }[key] ?? fallback)),
    };
    const certificates = {
      rootCertificate: jest.fn().mockReturnValue('root'),
      intermediateCertificate: jest.fn().mockReturnValue('intermediate'),
      issue: jest.fn((vehicleCode: string) => ({ vehicle_code: vehicleCode })),
    };
    const service = new PartnerAccessService(
      config as never,
      keys as never,
      vehicles as never,
      certificates as never,
    );

    const result = await service.issue({
      username: 'partner',
      password: 'secret',
      vehicleCodes: ['PMS-20'],
      ttlMinutes: 1,
    });

    expect(result.mqtt.clients[0].vehicle_code).toBe('PMS-20');
    expect(certificates.issue).toHaveBeenCalledWith('PMS-20', expect.any(Number));
  });

  it('簽多張車輛憑證時，每張之間讓出主執行緒（換金鑰時後端停 4 秒）', async () => {
    const codes = ['PMS01', 'PMS02', 'PMS03'];
    let turns = 0;
    const turnAt: number[] = [];
    const count = () => { turns += 1; if (turnAt.length < codes.length) setImmediate(count); };
    const service = new PartnerAccessService(
      { get: (key: string, fallback: string) => (key.startsWith('EXTERNAL_AUTH') ? 'x' : fallback) } as never,
      { create: (value: unknown) => value, save: async (value: unknown) => value, delete: jest.fn() } as never,
      { find: async () => codes.map((vehicleCode) => ({ vehicleCode })) } as never,
      {
        rootCertificate: () => 'root',
        intermediateCertificate: () => 'intermediate',
        issue: (code: string) => { turnAt.push(turns); return { vehicle_code: code }; },
      } as never,
    );
    setImmediate(count);
    const result = await service.issue({ username: 'x', password: 'x', vehicleCodes: codes });
    expect(result.mqtt.clients.map((client) => client.vehicle_code)).toEqual(codes);
    expect(new Set(turnAt).size).toBe(codes.length);
  });
});
