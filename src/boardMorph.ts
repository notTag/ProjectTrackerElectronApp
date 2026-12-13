import { nextTick, ref } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

export const morphingProjectPath = ref<string | null>(null)

const boardProjectPath = (route: RouteLocationNormalized) =>
  typeof route.params.projectPath === 'string' ? route.params.projectPath : null

const isDashboard = (route: RouteLocationNormalized) => route.path === '/'

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const canMorph = () => typeof document.startViewTransition === 'function' && !prefersReducedMotion()

export const installBoardMorph = (router: Router) => {
  const finishRouteRenderByNavigation = new WeakMap<RouteLocationNormalized, () => void>()

  router.beforeResolve(async (to, from) => {
    const projectPath = boardProjectPath(to) ?? boardProjectPath(from)
    const isDashboardBoardSwap = isDashboard(to) !== isDashboard(from) && from.matched.length > 0
    if (!projectPath || !isDashboardBoardSwap || !canMorph()) return

    morphingProjectPath.value = projectPath
    await nextTick()

    let finishRouteRender!: () => void
    const routeRendered = new Promise<void>((resolve) => {
      finishRouteRender = resolve
    })
    finishRouteRenderByNavigation.set(to, finishRouteRender)

    await new Promise<void>((startRouteRender) => {
      const morph = document.startViewTransition(() => {
        startRouteRender()
        return routeRendered
      })
      void morph.finished.finally(() => {
        if (morphingProjectPath.value === projectPath) morphingProjectPath.value = null
      })
    })
  })

  router.afterEach(async (to) => {
    const finishRouteRender = finishRouteRenderByNavigation.get(to)
    if (!finishRouteRender) return
    finishRouteRenderByNavigation.delete(to)
    await nextTick()
    finishRouteRender()
  })
}
