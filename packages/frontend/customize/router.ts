import { ref } from 'vue'

export type Route = 'entry' | 'create' | 'lists' | 'customize' | 'install'
const ROUTES: Route[] = ['entry', 'create', 'lists', 'customize', 'install']

function parse(): Route {
  const name = location.hash.replace(/^#\/?/, '').split('?')[0] as Route
  return ROUTES.includes(name) ? name : 'entry'
}

export const route = ref<Route>(parse())

window.addEventListener('hashchange', () => {
  route.value = parse()
  window.scrollTo(0, 0)
})

export function go(to: Route) {
  const hash = to === 'entry' ? '#/' : `#/${to}`
  if (location.hash === hash) route.value = to
  else location.hash = hash
}

export const href = (to: Route) => (to === 'entry' ? '#/' : `#/${to}`)
