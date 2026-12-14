import { useEffect, useState } from 'react'
import { resolveBrowserApiBaseUrl } from '../../../lib/browserApiBase'
import { getDataSourceById } from '../../dashboard/store/useDataSourceStore'

/** 全域參數還沒讀到時的值，與後端預設的車輛最高設計車速相同 */
export const DEFAULT_VEHICLE_MAX_SPEED_KMH = 40

let cached: number | null = null
let pending: Promise<number> | null = null

/**
 * 車輛最高設計車速（全域參數，BUG-036）。降級限速、虛擬圍籬速限的上限都照它；
 * 後端存檔時一樣會檢查，畫面只是提早提示。
 */
export async function fetchVehicleMaxSpeedKmh(): Promise<number> {
  const base = resolveBrowserApiBaseUrl(getDataSourceById('default-internal')?.backendUrl)
  const res = await fetch(`${base}/syncdrive-api/system/foundation/vehicle-speed-limits`)
  if (!res.ok) throw new Error(`車速上限取得失敗（${res.status}）`)
  const body = (await res.json()) as { vehicle_max_speed_kmh?: unknown }
  const value = Number(body.vehicle_max_speed_kmh)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_VEHICLE_MAX_SPEED_KMH
}

/** 系統基礎設定存檔後呼叫，讓其他畫面下次讀到新的上限 */
export function forgetVehicleMaxSpeedKmh(): void {
  cached = null
  pending = null
}

export function useVehicleMaxSpeedKmh(): number {
  const [value, setValue] = useState(cached ?? DEFAULT_VEHICLE_MAX_SPEED_KMH)
  useEffect(() => {
    // 已讀過就用初始值（cached），不再發請求
    if (cached != null) return
    let alive = true
    pending ??= fetchVehicleMaxSpeedKmh()
      .then((next) => (cached = next))
      .catch(() => {
        pending = null
        return DEFAULT_VEHICLE_MAX_SPEED_KMH
      })
    void pending.then((next) => {
      if (alive) setValue(next)
    })
    return () => {
      alive = false
    }
  }, [])
  return value
}
