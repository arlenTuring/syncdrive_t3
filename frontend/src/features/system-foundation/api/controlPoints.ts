import { useEffect, useState } from 'react'
import { resolveBrowserApiBaseUrl } from '../../../lib/browserApiBase'
import { getDataSourceById } from '../../dashboard/store/useDataSourceStore'

/** 系統設定有沒有停用控制點；每次開啟畫面（active）重讀，還沒讀到是 null。讀不到就當沒停用，跟後端預設一樣 */
export function useControlPointsDisabled(active: boolean): boolean | null {
  const [disabled, setDisabled] = useState<boolean | null>(null)
  useEffect(() => {
    if (!active) return
    let alive = true
    const base = resolveBrowserApiBaseUrl(getDataSourceById('default-internal')?.backendUrl)
    void fetch(`${base}/syncdrive-api/system/foundation/control-points`)
      .then((res) => (res.ok ? (res.json() as Promise<{ disabled?: unknown }>) : null))
      .catch(() => null)
      .then((body) => {
        if (alive) setDisabled(body?.disabled === true)
      })
    return () => {
      alive = false
    }
  }, [active])
  return disabled
}
