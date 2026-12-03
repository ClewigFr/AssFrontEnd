// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { applyHead, headOf, routes } from '@/router/routes'

vi.mock('@/api', () => ({ BACKEND_URL: 'https://api.example.com', api: { get: vi.fn() } }))

const route = (name, path) => ({ name, path, meta: routes.find(r => r.name === name)?.meta })
const SITE = 'https://ass.example.com'

describe('headOf', () => {
  it('gives the public pages a canonical address, the forms and private pages none', () => {
    expect(headOf(route('privacy', '/privacy'))).toMatchObject({ title: 'Politique de confidentialité | Anonymous Simple Stats', noindex: false, canonical: '/privacy' })
    expect(headOf(route('register', '/register'))).toMatchObject({ noindex: true, canonical: null })
    expect(headOf(route('apps', '/apps'))).toEqual({ title: 'Anonymous Simple Stats', description: null, noindex: true, canonical: null })
    expect(headOf(route('not-found', '/nope'))).toMatchObject({ noindex: true, canonical: null })
  })
})

describe('applyHead', () => {
  it('follows the user from page to page', () => {
    applyHead(document, route('home', '/'), SITE)
    expect(document.title).toBe('Analytics anonymes pour apps Android et iOS | Anonymous Simple Stats')
    expect(document.querySelector('link[rel=canonical]').href).toBe('https://ass.example.com/')
    expect(document.querySelector('meta[name=description]').content).toContain('anonymes par conception')
    expect(document.querySelector('meta[name=robots]')).toBeNull()

    applyHead(document, route('login', '/login'), SITE)
    expect(document.title).toBe('Se connecter | Anonymous Simple Stats')
    expect(document.querySelector('link[rel=canonical]')).toBeNull()
    expect(document.querySelector('meta[name=description]')).toBeNull()
    expect(document.querySelectorAll('meta[name=robots]')).toHaveLength(1)

    applyHead(document, route('legal', '/legal'), SITE)
    expect(document.querySelector('link[rel=canonical]').href).toBe('https://ass.example.com/legal')
    expect(document.querySelector('meta[name=robots]')).toBeNull()
  })

  it('writes no canonical link without SITE_URL', () => {
    applyHead(document, route('home', '/'), '')
    expect(document.querySelector('link[rel=canonical]')).toBeNull()
  })
})
