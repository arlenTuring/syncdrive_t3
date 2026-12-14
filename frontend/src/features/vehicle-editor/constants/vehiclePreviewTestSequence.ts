import i18n from '../../../i18n';

export interface VehiclePreviewTestStep {
  readonly label: string;
  data: Record<string, unknown>;
}

function doorFields(
  fl: number,
  fr: number,
  rl: number,
  rr: number,
): Record<string, number> {
  return {
    door_fl_open_percent: fl,
    door_fr_open_percent: fr,
    door_rl_open_percent: rl,
    door_rr_open_percent: rr,
    door_open_percent: Math.max(fl, fr, rl, rr),
  };
}

/** Domain data values stored in previewData — matched against VehiclePreviewTestPanel options */
const DIR_DOWN = '下行';
const DIR_UP = '上行';

/** 線性預覽測試：班次 → 方向 → 車門 → 車燈 → 行為做動 */
export const VEHICLE_PREVIEW_TEST_SEQUENCE: VehiclePreviewTestStep[] = [
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s1'); },
    data: {
      trip_code: 'D0950',
      badge_label: 'D0950',
      direction_label: DIR_DOWN,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: false,
      tail_light_on: false,
      operation_actions: ['charging'],
      operation_action: 'charging',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s2'); },
    data: {
      trip_code: 'U0951',
      badge_label: 'U0951',
      direction_label: DIR_UP,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: false,
      tail_light_on: false,
      operation_actions: ['charging'],
      operation_action: 'charging',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s3'); },
    data: {
      trip_code: 'U0951',
      badge_label: 'U0951',
      direction_label: DIR_UP,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: true,
      tail_light_on: true,
      operation_actions: ['charging'],
      operation_action: 'charging',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s4'); },
    data: {
      trip_code: 'U0951',
      badge_label: 'U0951',
      direction_label: DIR_UP,
      vehicle_code: 'PMS01',
      ...doorFields(50, 50, 0, 0),
      head_light_on: true,
      tail_light_on: true,
      operation_actions: ['door_open'],
      operation_action: 'door_open',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s5'); },
    data: {
      trip_code: 'U0951',
      badge_label: 'U0951',
      direction_label: DIR_UP,
      vehicle_code: 'PMS01',
      ...doorFields(100, 100, 100, 100),
      head_light_on: true,
      tail_light_on: true,
      operation_actions: ['door_open'],
      operation_action: 'door_open',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s6'); },
    data: {
      trip_code: 'U0951',
      badge_label: 'U0951',
      direction_label: DIR_UP,
      vehicle_code: 'PMS01',
      ...doorFields(100, 100, 100, 100),
      head_light_on: true,
      tail_light_on: true,
      operation_actions: ['door_open', 'charging'],
      operation_action: 'door_open',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s7'); },
    data: {
      trip_code: 'U0951',
      badge_label: 'U0951',
      direction_label: DIR_UP,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: true,
      tail_light_on: true,
      operation_actions: ['door_close', 'dispatch'],
      operation_action: 'dispatch',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s8'); },
    data: {
      trip_code: 'D0952',
      badge_label: 'D0952',
      direction_label: DIR_DOWN,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: true,
      tail_light_on: false,
      operation_actions: ['alert'],
      operation_action: 'alert',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s9'); },
    data: {
      trip_code: 'D0952',
      badge_label: 'D0952',
      direction_label: DIR_DOWN,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: false,
      tail_light_on: true,
      operation_actions: ['wash', 'signal'],
      operation_action: 'wash',
    },
  },
  {
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.previewSeq.s10'); },
    data: {
      trip_code: 'D0952',
      badge_label: 'D0952',
      direction_label: DIR_DOWN,
      vehicle_code: 'PMS01',
      ...doorFields(0, 0, 0, 0),
      head_light_on: false,
      tail_light_on: false,
      operation_actions: ['parking'],
      operation_action: 'parking',
    },
  },
];

export const VEHICLE_PREVIEW_TEST_INTERVAL_MS = 2800;
