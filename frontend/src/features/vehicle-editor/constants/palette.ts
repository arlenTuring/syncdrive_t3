import i18n from '../../../i18n';
import type { VehicleElementType } from '../types';

export const VEHICLE_PALETTE: {
  type: VehicleElementType;
  readonly label: string;
  color: string;
  readonly description: string;
}[] = [
  {
    type: 'body',
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.body'); },
    color: '#3B67AC',
    description: 'vehicle_body.svg',
  },
  {
    type: 'text',
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.text'); },
    color: '#f59e0b',
    get description() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.textDesc'); },
  },
  {
    type: 'light',
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.light'); },
    color: '#fbbf24',
    get description() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.lightDesc'); },
  },
  {
    type: 'door',
    get label() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.door'); },
    color: '#38bdf8',
    get description() { return i18n.t('mapFenceExt.vehicleEditorExt.palette.doorDesc'); },
  },
];

export const DEFAULT_BODY_IMAGE = 'body/vehicle_body.svg';
export const DEFAULT_BODY_TINT = '#3B67AC';
/** vehicle_body.svg 在載具上直立顯示（-90°）的視覺寬高 */
export const BODY_DISPLAY_WIDTH = 32;
export const BODY_DISPLAY_HEIGHT = 85;
export const DEFAULT_BODY_ELEMENT_WIDTH = 48;
export const DEFAULT_BODY_ELEMENT_HEIGHT = 128;
export const MAP_BODY_ELEMENT_WIDTH = 420;
export const MAP_BODY_ELEMENT_HEIGHT = 100;
export const DEFAULT_LIGHT_IMAGE = 'lights/lights.png';

export function isVehicleLightImage(imageFile: string | undefined): boolean {
  const v = (imageFile ?? '').trim();
  return v === DEFAULT_LIGHT_IMAGE || v.endsWith('lights/lights.png') || v.endsWith('/lights.png');
}
export const DEFAULT_DOOR_IMAGE = 'door/door.svg';
export const DEFAULT_DOOR_COLOR = '#F3F4F6';
