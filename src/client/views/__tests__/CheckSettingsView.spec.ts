import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildInitialModels, buildModelInput } from '#core/__tests__/modelInput.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { button, field, press, type } from '@/__tests__/accessPage'
import { buildChecksResponse } from '@/__tests__/checkBuilders'
import {
  buildCheckSettings,
  buildSettingsChange,
  SIEB_HOSTS,
} from '@/__tests__/checkSettingsBuilders'
import { mountWithRouter, type RoutedMount } from '@/__tests__/mountWithRouter'
import { ApiError } from '@/api/ApiError'
import { fetchChecks } from '@/api/checksApi'
import {
  fetchCheckSettings,
  fetchCheckSettingsChanges,
  saveModelSettings,
  saveWebHostSettings,
} from '@/api/checkSettingsApi'
import { useChecksStore } from '@/stores/checksStore'
import { useLabelsStore } from '@/stores/labelsStore'
import CheckSettingsView from '@/views/CheckSettingsView.vue'

vi.mock('@/api/checkSettingsApi', () => ({
  fetchCheckSettings: vi.fn<typeof fetchCheckSettings>(),
  fetchCheckSettingsChanges: vi.fn<typeof fetchCheckSettingsChanges>(),
  saveModelSettings: vi.fn<typeof saveModelSettings>(),
  saveWebHostSettings: vi.fn<typeof saveWebHostSettings>(),
}))
vi.mock('@/api/checksApi', () => ({ fetchChecks: vi.fn<typeof fetchChecks>() }))

let mounted: RoutedMount | null = null

/**
 * Mounts the page with stored settings.
 * @param {Parameters<typeof buildCheckSettings>[0]} settings - Settings to store
 * @returns {Promise<RoutedMount>} - Wrapper and router
 */
const showPage = async (
  settings: Parameters<typeof buildCheckSettings>[0] = {},
): Promise<RoutedMount> => {
  vi.mocked(fetchCheckSettings).mockResolvedValue(buildCheckSettings(settings))
  mounted = await mountWithRouter(CheckSettingsView, '/checkSettings')
  await flushPromises()
  return mounted
}

/**
 * Returns a radio by its label.
 * @param {string} label - Label
 * @returns {HTMLElement} - Radio
 */
const radio = (label: string): HTMLElement =>
  [...document.body.querySelectorAll<HTMLElement>('[role="radio"]')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )!

/**
 * Returns the text of a tier of the table.
 * @param {string} tier - Tier
 * @returns {string} - Text
 */
const tierText = (tier: string): string =>
  document.body.querySelector(`[data-tier="${tier}"]`)!.textContent ?? ''

/**
 * Returns the switch of the escalation.
 * @returns {HTMLInputElement} - Checkbox
 */
const escalationSwitch = (): HTMLInputElement =>
  document.body.querySelector<HTMLInputElement>('.escalation input[type="checkbox"]')!

/**
 * Picks an option of a select.
 * @param {string} label - Label of the select
 * @param {string} value - Option value
 * @returns {void}
 */
const pick = (label: string, value: string): void => {
  const select = field(label) as unknown as HTMLSelectElement

  select.value = value
  select.dispatchEvent(new Event('change'))
}

/**
 * Returns the checkbox of a built-in host.
 * @param {string} host - Host
 * @returns {HTMLInputElement} - Checkbox
 */
const builtIn = (host: string): HTMLInputElement =>
  [...document.body.querySelectorAll('label')]
    .find((label) => label.textContent?.trim() === host)!
    .querySelector('input')!

/**
 * Types a host and presses Add host.
 * @param {string} host - Host as typed
 * @returns {Promise<void>}
 */
const addHost = async (host: string): Promise<void> => {
  type('Add a host', host)
  await flushPromises()
  await press('Add host')
}

/**
 * Submits the form of a save button.
 * @param {string} name - Button
 * @returns {Promise<void>}
 */
const submit = async (name: string): Promise<void> => {
  button(name)!
    .closest('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }))
  await flushPromises()
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(fetchCheckSettingsChanges).mockResolvedValue({ changes: [], next: null })
})

afterEach(() => {
  mounted?.wrapper.unmount()
  mounted = null
  document.body.innerHTML = ''
})

describe('CheckSettingsView', () => {
  it('shows the worker default, the built-in hosts read-only and an empty log', async () => {
    await showPage()

    expect(field('Model, Default')!.value).toBe('')
    expect(radio('Worker decides').getAttribute('aria-checked')).toBe('true')
    expect(document.body.textContent).toContain('SIEB_CHECKER_WEB_DOMAINS')
    expect(document.body.textContent).toContain(
      `Built-in hosts, ${DEFAULT_WEB_HOSTS.length} of ${DEFAULT_WEB_HOSTS.length} on`,
    )
    expect(builtIn('quay.io').closest('fieldset')!.disabled).toBe(true)
    expect(field('Add a host')).toBeNull()
    expect(document.body.textContent).toContain('Nobody changed these settings yet.')
    expect(button('Save model and effort')!.disabled).toBe(true)
    expect(button('Save web hosts')!.disabled).toBe(true)
  })

  it('explains that Auto-check is off', async () => {
    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ enabled: false }))
    await showPage()
    await useChecksStore().refresh()
    await flushPromises()

    expect(document.body.textContent).toContain('Auto-check is off')
    expect(field('Model, Default')).toBeNull()
  })

  it('offers a retry when the settings cannot be loaded', async () => {
    vi.mocked(fetchCheckSettings).mockRejectedValueOnce(new Error('offline'))
    mounted = await mountWithRouter(CheckSettingsView, '/checkSettings')
    await flushPromises()
    expect(document.body.textContent).toContain('Could not load the settings: offline')

    vi.mocked(fetchCheckSettings).mockResolvedValue(buildCheckSettings())
    await press('Retry')
    expect(field('Model, Default')).not.toBeNull()
  })

  it('lists the changes and loads older ones', async () => {
    vi.mocked(fetchCheckSettingsChanges)
      .mockResolvedValueOnce({
        changes: [
          buildSettingsChange({ id: 9, kind: 'host_added', subject: 'docs.vendor.org' }),
          buildSettingsChange({ id: 8, before: 'opus', after: null }),
          buildSettingsChange({ id: 6, subject: 'rest', before: null, after: 'sonnet' }),
          buildSettingsChange({ id: 5, kind: 'escalation', subject: null, after: 'off' }),
        ],
        next: 8,
      })
      .mockResolvedValueOnce({
        changes: [buildSettingsChange({ id: 7, kind: 'hosts_source', after: 'sieb' })],
        next: null,
      })
    await showPage()

    expect(document.body.textContent).toContain('Host added: docs.vendor.org')
    expect(document.body.textContent).toContain('Model set to worker default, was opus')
    expect(document.body.textContent).toContain('Rest: model set to sonnet, was inherited')
    expect(document.body.textContent).toContain('Escalation switched off')

    await press('Show older changes')

    expect(fetchCheckSettingsChanges).toHaveBeenLastCalledWith(8)
    expect(document.body.textContent).toContain('Web hosts: the list of this page decides')
    expect(button('Show older changes')).toBeUndefined()
  })

  it('names sieb as who set the initial choices', async () => {
    vi.mocked(fetchCheckSettingsChanges).mockResolvedValue({
      changes: [
        buildSettingsChange({ id: 3, kind: 'effort', subject: 'kev', by: 'sieb', after: 'xhigh' }),
        buildSettingsChange({ id: 2, kind: 'effort', by: 'sieb', after: 'high' }),
        buildSettingsChange({ id: 1, by: 'sieb' }),
      ],
      next: null,
    })
    await showPage()

    expect(
      [...document.body.querySelectorAll('.change')].map((entry) => [
        entry.querySelector('.text')!.textContent,
        entry.querySelector('.meta')!.textContent?.split(',')[0]?.trim(),
      ]),
    ).toEqual([
      ['KEV: effort set to xhigh, was inherited', 'sieb (automatic)'],
      ['Effort set to high, was worker default', 'sieb (automatic)'],
      ['Model set to opus, was worker default', 'sieb (automatic)'],
    ])
  })
})

describe('model and effort', () => {
  it('show the initial choices of every tier', async () => {
    await showPage({ models: buildInitialModels() })

    expect(tierText('kev')).toContain('opus, xhigh effort')
    expect(tierText('critical')).toContain('opus, high effort')
    expect(tierText('high')).toContain('opus, high effort')
    expect(tierText('rest')).toContain('opus, medium effort')
  })

  it('keep the effort of a tier when only Default is cleared', async () => {
    await showPage({ models: buildInitialModels() })
    vi.mocked(saveModelSettings).mockImplementation(async (input) =>
      buildCheckSettings({ models: { ...input, version: 2 } }),
    )
    type('Model, Default', '')
    pick('Effort, Default', 'inherit')
    await flushPromises()
    await submit('Save model and effort')

    expect(saveModelSettings).toHaveBeenCalledWith(buildInitialModels({ default: {} }))
    expect(tierText('kev')).toContain('worker default, xhigh effort')
    expect(tierText('high')).toContain('Worker default')
  })

  it('can be cleared to let the worker decide', async () => {
    await showPage({ models: buildInitialModels() })
    vi.mocked(saveModelSettings).mockImplementation(async (input) =>
      buildCheckSettings({ models: { ...input, version: 2 } }),
    )
    type('Model, Default', '')
    pick('Effort, Default', 'inherit')
    pick('Effort, KEV', 'inherit')
    pick('Effort, Rest', 'inherit')
    await flushPromises()
    await submit('Save model and effort')

    expect(saveModelSettings).toHaveBeenCalledWith(buildModelInput())
    expect(tierText('rest')).toContain('Worker default')
  })

  it('are saved with the version they are based on', async () => {
    await showPage({ models: { version: 4 } })
    vi.mocked(saveModelSettings).mockResolvedValue(
      buildCheckSettings({
        models: { version: 5, choices: { default: { model: 'opus', effort: 'high' } } },
      }),
    )

    type('Model, Default', ' opus ')
    pick('Effort, Default', 'high')
    await flushPromises()
    await submit('Save model and effort')

    expect(saveModelSettings).toHaveBeenCalledWith(
      buildModelInput({ version: 4, choices: { default: { model: 'opus', effort: 'high' } } }),
    )
    expect(button('Save model and effort')!.disabled).toBe(true)
    expect(document.body.textContent).not.toContain('Unsaved changes')
  })

  it('show what each tier runs with as they are typed', async () => {
    await showPage({ models: { choices: { default: { model: 'opus', effort: 'high' } } } })

    expect(tierText('default')).toContain('opus, high effort')
    expect(tierText('rest')).toContain('opus, high effort')
    expect(field('Model, Rest')!.placeholder).toBe('Inherits')

    type('Model, Rest', 'sonnet')
    pick('Effort, Default', 'xhigh')
    await flushPromises()

    expect(tierText('rest')).toContain('sonnet, xhigh effort')
    expect(tierText('kev')).toContain('opus, xhigh effort')
  })

  it('save tiers and the escalation with one version', async () => {
    await showPage({ models: { version: 2 } })
    vi.mocked(saveModelSettings).mockImplementation(async (input) =>
      buildCheckSettings({ models: { ...input, version: 3 } }),
    )
    type('Model, KEV', 'opus')
    pick('Effort, KEV', 'xhigh')
    type('Escalation model', 'claude-opus-4-1')
    escalationSwitch().click()
    await flushPromises()
    await submit('Save model and effort')

    expect(saveModelSettings).toHaveBeenCalledWith(
      buildModelInput({
        version: 2,
        choices: { kev: { model: 'opus', effort: 'xhigh' } },
        escalation: { enabled: false, model: 'claude-opus-4-1' },
      }),
    )
    expect(button('Save model and effort')!.disabled).toBe(true)
  })

  it('refuse an empty escalation model', async () => {
    await showPage()
    type('Escalation model', ' ')
    await flushPromises()
    await submit('Save model and effort')

    expect(saveModelSettings).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field('Escalation model'))
    expect(document.body.textContent).toContain('Required.')
  })

  it('say that the KEV tier matches nothing without a KEV source', async () => {
    await showPage()
    expect(tierText('kev')).not.toContain('Matches nothing')

    useLabelsStore().data = { exposure: true, owners: [], kev: 'none' }
    await flushPromises()
    expect(tierText('kev')).toContain('Matches nothing: this sieb has no KEV source.')
  })

  it('warn about cheaper models and offer no way to fill in all tiers', async () => {
    await showPage()

    expect(document.body.textContent).toContain('Compare a cheaper model with Opus')
    expect([
      ...button('Save model and effort')!.closest('form')!.querySelectorAll('button'),
    ]).toHaveLength(1)
  })

  it('name an invalid model below its field and focus it', async () => {
    await showPage()
    type('Model, Default', 'Opus --effort max')
    await flushPromises()
    await submit('Save model and effort')

    const input = field('Model, Default')!

    expect(saveModelSettings).not.toHaveBeenCalled()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(
      document.getElementById(input.getAttribute('aria-describedby')!.split(' ').at(-1)!)!
        .textContent,
    ).toContain('Not a model alias or id')
    expect(document.activeElement).toBe(input)
  })

  it('show the refusal of the server at the field', async () => {
    await showPage()
    vi.mocked(saveModelSettings).mockRejectedValue(
      new ApiError(
        400,
        { error: 'validation', errors: [{ field: 'choices.default.model', code: 'invalid' }] },
        '/x',
      ),
    )
    type('Model, Default', 'opus')
    await flushPromises()
    await submit('Save model and effort')

    expect(field('Model, Default')!.getAttribute('aria-invalid')).toBe('true')
    expect(field('Model, Default')!.value).toBe('opus')
  })

  it('keep the input on a conflict until the saved settings are loaded', async () => {
    await showPage()
    vi.mocked(saveModelSettings).mockRejectedValue(
      new ApiError(409, { error: 'settings_changed' }, '/x'),
    )
    type('Model, Default', 'opus')
    await flushPromises()
    await submit('Save model and effort')

    expect(document.body.textContent).toContain('somebody else changed these settings')
    expect(field('Model, Default')!.value).toBe('opus')

    vi.mocked(fetchCheckSettings).mockResolvedValue(
      buildCheckSettings({
        models: { version: 1, choices: { default: { model: 'haiku', effort: null } } },
      }),
    )
    await press('Load saved settings')

    expect(field('Model, Default')!.value).toBe('haiku')
    expect(document.body.textContent).not.toContain('somebody else changed')
  })
})

describe('web hosts', () => {
  it('are switched off, added and removed, then saved as a whole', async () => {
    await showPage({ webHosts: SIEB_HOSTS })
    vi.mocked(saveWebHostSettings).mockResolvedValue(buildCheckSettings({ webHosts: SIEB_HOSTS }))

    expect(builtIn('quay.io').checked).toBe(false)
    expect(document.body.textContent).toContain('bob,')

    builtIn('ghcr.io').click()
    builtIn('quay.io').click()
    await addHost('  Wiki.Vendor.NET ')
    await press('Remove docs.vendor.org')
    expect(document.body.textContent).toContain('not saved yet')
    expect(field('Add a host')!.value).toBe('')
    await submit('Save web hosts')

    expect(saveWebHostSettings).toHaveBeenCalledWith({
      version: 3,
      source: 'sieb',
      disabled: ['ghcr.io'],
      own: ['wiki.vendor.net'],
    })
  })

  it.each([
    ['https://a.org', 'without https://'],
    ['10.0.0.1', 'IP addresses are not allowed'],
    ['app.localhost', 'Internal, reserved and loopback'],
    ['*.github.io', 'Too broad'],
    ['quay.io', 'Part of the built-in list'],
    ['docs.vendor.org', 'Already in the list'],
    ['', 'Enter a host'],
  ])('refuse %j with a message at the field', async (host, message) => {
    await showPage({ webHosts: SIEB_HOSTS })
    await addHost(host)

    expect(field('Add a host')!.getAttribute('aria-invalid')).toBe('true')
    expect(document.body.textContent).toContain(message)
    expect(document.activeElement).toBe(field('Add a host'))
  })

  it('take a typed host along with the save, or keep it when it is refused', async () => {
    await showPage({ webHosts: SIEB_HOSTS })
    vi.mocked(saveWebHostSettings).mockResolvedValue(buildCheckSettings({ webHosts: SIEB_HOSTS }))
    type('Add a host', 'localhost')
    await flushPromises()
    await submit('Save web hosts')

    expect(saveWebHostSettings).not.toHaveBeenCalled()
    expect(field('Add a host')!.value).toBe('localhost')

    type('Add a host', 'wiki.vendor.net')
    await flushPromises()
    await submit('Save web hosts')

    expect(vi.mocked(saveWebHostSettings).mock.calls[0]?.[0].own).toEqual([
      'docs.vendor.org',
      'wiki.vendor.net',
    ])
  })

  it('warn about wildcards while they are typed and in the list', async () => {
    await showPage({ webHosts: SIEB_HOSTS })
    expect(document.body.textContent).not.toContain('allows every name below it')

    type('Add a host', '*.vendor.net')
    await flushPromises()
    expect(document.body.textContent).toContain('allows every name below it')

    await press('Add host')
    expect(document.body.textContent).toContain('Wildcard host:')
  })

  it('block a wildcard over a host that is switched off', async () => {
    await showPage({ webHosts: SIEB_HOSTS })
    await addHost('*.debian.org')
    builtIn('packages.debian.org').click()
    await flushPromises()
    await submit('Save web hosts')

    expect(saveWebHostSettings).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Would allow a built-in host that is switched off')
  })

  it('ask before private code can leave through a new host', async () => {
    await showPage({ webHosts: SIEB_HOSTS, privateAccess: true })
    vi.mocked(saveWebHostSettings)
      .mockRejectedValueOnce(new ApiError(409, { error: 'private_access_confirm_required' }, '/x'))
      .mockResolvedValueOnce(buildCheckSettings({ webHosts: SIEB_HOSTS }))

    expect(document.body.textContent).toContain('Private access is on.')
    await addHost('wiki.vendor.net')
    await submit('Save web hosts')

    const dialog = document.body.querySelector('[role="alertdialog"]')!

    expect(dialog.textContent).toContain('wiki.vendor.net')
    expect(dialog.textContent).not.toContain('docs.vendor.org')
    expect(vi.mocked(saveWebHostSettings).mock.calls[0]?.[0]).not.toHaveProperty('confirmPrivate')

    await press('Allow and save')

    expect(vi.mocked(saveWebHostSettings).mock.calls[1]?.[0].confirmPrivate).toBe(true)
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull()
  })

  it('ask before the worker or the list of the page decides', async () => {
    await showPage({ webHosts: { ...SIEB_HOSTS, own: [] }, privateAccess: true })
    vi.mocked(saveWebHostSettings).mockRejectedValue(
      new ApiError(409, { error: 'private_access_confirm_required' }, '/x'),
    )
    radio('Worker decides').click()
    await flushPromises()
    await submit('Save web hosts')

    expect(document.body.querySelector('[role="alertdialog"]')!.textContent).toContain(
      'The worker then decides, sieb does not know its hosts.',
    )
  })

  it('name a built-in host that is switched on again in the question', async () => {
    await showPage({ webHosts: SIEB_HOSTS, privateAccess: true })
    vi.mocked(saveWebHostSettings).mockRejectedValue(
      new ApiError(409, { error: 'private_access_confirm_required' }, '/x'),
    )
    builtIn('quay.io').click()
    await flushPromises()
    await submit('Save web hosts')

    expect(document.body.querySelector('[role="alertdialog"] li')!.textContent).toBe('quay.io')
  })

  it('show own hosts nobody confirmed and confirm the stored list, unsaved input stays', async () => {
    const hosts = {
      ...SIEB_HOSTS,
      own: [
        ...SIEB_HOSTS.own,
        {
          host: 'a.vendor.org',
          addedBy: 'bob',
          addedAt: '2026-06-01T10:00:00.000Z',
          confirmed: false,
        },
      ],
    }
    const confirmed = hosts.own.map((host) => ({ ...host, confirmed: true }))

    await showPage({ webHosts: hosts, privateAccess: true })
    vi.mocked(saveWebHostSettings).mockResolvedValue(
      buildCheckSettings({
        webHosts: { ...hosts, version: 4, own: confirmed },
        privateAccess: true,
      }),
    )

    expect(document.body.textContent).toContain('Not sent to checks: a.vendor.org.')
    builtIn('ghcr.io').click()
    await flushPromises()
    await press('Confirm hosts')

    expect(
      [...document.body.querySelectorAll('[role="alertdialog"] li')].map(
        (item) => item.textContent,
      ),
    ).toEqual(['a.vendor.org'])
    await press('Allow and save')

    expect(saveWebHostSettings).toHaveBeenCalledExactlyOnceWith({
      version: 3,
      source: 'sieb',
      disabled: ['quay.io'],
      own: ['docs.vendor.org', 'a.vendor.org'],
      confirmPrivate: true,
    })
    expect(document.body.textContent).not.toContain('Not sent to checks')
    expect(builtIn('ghcr.io').checked).toBe(false)
    expect(button('Save web hosts')!.disabled).toBe(false)
  })

  it('say nothing about unconfirmed hosts that apply or are not sent', async () => {
    const own = SIEB_HOSTS.own.map((host) => ({ ...host, confirmed: false }))

    await showPage({ webHosts: { ...SIEB_HOSTS, own } })
    expect(document.body.textContent).not.toContain('Not sent to checks')
    mounted?.wrapper.unmount()
    await showPage({ webHosts: { ...SIEB_HOSTS, own, source: 'worker' }, privateAccess: true })
    expect(document.body.textContent).not.toContain('Not sent to checks')
  })

  it('name a refusal of the server with the host it is about', async () => {
    await showPage({ webHosts: SIEB_HOSTS })
    vi.mocked(saveWebHostSettings).mockRejectedValue(
      new ApiError(
        400,
        { error: 'validation', errors: [{ field: 'own.0', code: 'internal_name' }] },
        '/x',
      ),
    )
    builtIn('ghcr.io').click()
    await flushPromises()
    await submit('Save web hosts')

    expect(document.body.querySelector('[role="alert"]')?.textContent).toBeDefined()
    expect(document.body.textContent).toContain('docs.vendor.org: Internal, reserved')
  })
})

describe('unsaved settings', () => {
  it('hold a navigation until they are discarded', async () => {
    const { router } = await showPage()

    type('Model, Default', 'opus')
    await flushPromises()
    void router.push('/checks')
    await flushPromises()

    expect(document.body.textContent).toContain('Discard the unsaved settings?')
    await press('Keep editing')
    expect(router.currentRoute.value.path).toBe('/checkSettings')
    expect(field('Model, Default')!.value).toBe('opus')

    void router.push('/checks')
    await flushPromises()
    await press('Discard')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/checks')
  })

  it('do not hold a panel that opens over the page, nor a clean page', async () => {
    const { router } = await showPage()

    type('Model, Default', 'opus')
    await flushPromises()
    await router.push('/checkSettings?finding=1')
    expect(router.currentRoute.value.query.finding).toBe('1')

    type('Model, Default', '')
    await flushPromises()
    await router.push('/checks')
    expect(router.currentRoute.value.path).toBe('/checks')
  })

  it('ask the browser before the tab closes', async () => {
    await showPage()
    const closing = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true })

      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    expect(closing()).toBe(false)
    type('Model, Default', 'opus')
    await flushPromises()
    expect(closing()).toBe(true)
  })

  it('survive newer settings from the server', async () => {
    await showPage({ webHosts: SIEB_HOSTS })
    builtIn('ghcr.io').click()
    type('Model, Default', 'opus')
    await flushPromises()

    vi.mocked(saveModelSettings).mockResolvedValue(
      buildCheckSettings({
        models: { version: 1, choices: { default: { model: 'opus', effort: null } } },
        webHosts: { ...SIEB_HOSTS, version: 8, disabled: [] },
      }),
    )
    await submit('Save model and effort')

    expect(builtIn('ghcr.io').checked).toBe(false)
    vi.mocked(saveWebHostSettings).mockRejectedValue(
      new ApiError(409, { error: 'settings_changed' }, '/x'),
    )
    await submit('Save web hosts')
    expect(vi.mocked(saveWebHostSettings).mock.calls[0]?.[0].version).toBe(3)
  })
})
