import { useLayoutEffect } from 'react'
import { useOutletContext } from 'react-router'
import { useLogoutMutation, type AccountSession } from '@/features/auth/authApi'
import { api, allPages, download, fileDigest, uploadFile, verifiedFile } from '@/features/gateway/api'
import { errorMessage, fetchArtifact, gateway, request } from '@/features/integration/api'
import { RunLauncher } from '@/features/integration/launcher'
import { PrototypePage } from './PrototypePage'

const service = { api, allPages, download, fileDigest, uploadFile, verifiedFile, fetchArtifact, gateway, request, errorMessage }

export function ServicePage() {
  const session = useOutletContext<AccountSession>()
  const [logout] = useLogoutMutation()
  useLayoutEffect(() => {
    const launcher = (project: string) => new RunLauncher(
      gateway, window.sessionStorage, undefined, `${session.user?.id}.${project}`,
    )
    Object.assign(window, { regGaugeService: { ...service, session, launcher, logoutAccount: () => logout().unwrap() } })
    return () => { Reflect.deleteProperty(window, 'regGaugeService') }
  }, [session, logout])
  return <PrototypePage />
}
