import { nextTick, ref } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

export const morphingProjectPath = ref<string | null>(null)

const boardProjectPath = (route: RouteLocationNormalized) =>
  typeof route.params.projectPath === 'string' ? route.params.projectPath : null

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const canMorph = () => typeof document.startViewTransition === 'function' && !prefersReducedMotion()

export const installBoardMorph = (router: Router) => {
  let finishRouteRender: (() => void) | null = null

  router.beforeResolve(async (to, from) => {
    const projectPath = boardProjectPath(to) ?? boardProjectPath(from)
    const isDashboardBoardSwap = to.matched.length > 0 && from.matched.length > 0 && to.path !== from.path
    if (!projectPath || !isDashboardBoardSwap || !canMorph()) return

    morphingProjectPath.value = projectPath
    await nextTick()
    await new Promise<void>((startRouteRender) => {
      document.startViewTransition(() => {
        startRouteRender()
        return new Promise<void>((resolveRouteRender) => {
          finishRouteRender = resolveRouteRender
        })
      })
    })
  })

  router.afterEach(async () => {
    if (!finishRouteRender) return
    await nextTick()
    finishRouteRender()
    finishRouteRender = null
  })
}
