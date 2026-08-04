import './css/index.scss'

const classEntries = import.meta.glob('./classes/*/index.js')

function buildClassRoutes() {
  const routesByNumber = new Map()
  const routesByFolder = new Map()

  for (const [entryKey, loadClass] of Object.entries(classEntries)) {
    const folderMatch = entryKey.match(/^\.\/classes\/([^/]+)\/index\.js$/)

    if (!folderMatch) continue

    const folder = folderMatch[1]
    const numberMatch = folder.match(/^(\d+)/)

    if (!numberMatch) continue

    const number = numberMatch[1]
    const existingRoute = routesByNumber.get(number)

    if (existingRoute) {
      throw new Error(
        `Duplicate class number "${number}" in folders "${existingRoute.folder}" and "${folder}".`
      )
    }

    const route = { folder, loadClass, number }
    routesByNumber.set(number, route)
    routesByFolder.set(folder, route)
  }

  return { routesByNumber, routesByFolder }
}

function showRouteError(title, message) {
  const main = document.querySelector('main')

  if (!main) return

  const error = document.createElement('section')
  const heading = document.createElement('h1')
  const details = document.createElement('p')

  error.style.cssText = 'min-height: 100vh; display: grid; place-content: center; gap: 1rem; padding: 2rem; text-align: center;'
  heading.textContent = title
  details.textContent = message

  error.append(heading, details)
  main.replaceChildren(error)
}

async function loadRoute() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'

  if (pathname === '/') {
    await import('./index.js')
    return
  }

  const match = pathname.match(/^\/classes\/([^/]+)$/)

  if (match) {
    const routeSegment = match[1]
    const { routesByNumber, routesByFolder } = buildClassRoutes()
    const numberedRoute = routesByNumber.get(routeSegment)

    if (numberedRoute) {
      await numberedRoute.loadClass()
      return
    }

    const folderRoute = routesByFolder.get(routeSegment)

    if (folderRoute) {
      const canonicalPath = `/classes/${folderRoute.number}`
      window.location.replace(
        `${canonicalPath}${window.location.search}${window.location.hash}`
      )
      return
    }

    console.error(`Class route not found: ${pathname}`)
    showRouteError(
      'Class not found',
      `No class entry exists for route ${pathname}.`
    )
    return
  }

  console.error(`Route not found: ${pathname}`)
  showRouteError('Page not found', `No development route matches ${pathname}.`)
}

loadRoute().catch((error) => {
  console.error('Failed to load route:', error)
  showRouteError('Page failed to load', error.message)
})
