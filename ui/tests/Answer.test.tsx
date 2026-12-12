import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../src/api'
import App from '../src/App'
import { BodyView } from '../src/components/BodyView'

const answer = (body: string): api.Response => ({
  status: 200, statusText: 'OK', url: 'http://x.dev', headers: [{ name: 'content-type', value: 'application/json' }],
  body, truncated: false, size: body.length, timing: { dnsMs: 0, connectMs: 0, waitingMs: 5, downloadMs: 1, totalMs: 6 },
})
const address = (url: string) => fireEvent.change(screen.getByLabelText('Address'), { target: { value: url } })
const send = () => fireEvent.click(screen.getByRole('button', { name: /^Send/ }))
const openSaved = async (name: string) => fireEvent.click(await screen.findByText(name, { selector: '.u' }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('which answer is shown', () => {
  it('never shows the answer of another request, and brings back its own', async () => {
    vi.spyOn(api, 'sendRequest').mockResolvedValueOnce(answer('{"who":"me"}')).mockResolvedValueOnce(answer('{"order":7}'))
    render(<App />)
    fireEvent.click(screen.getByRole('tab', { name: 'Saved' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open a folder' }))
    await openSaved('Get me')
    await waitFor(() => expect(screen.getByLabelText('Address')).toHaveProperty('value', '{{base}}/headers'))
    send()
    await screen.findByText('"who"')

    await openSaved('Create order')
    await waitFor(() => expect(screen.queryByText('"who"')).toBeNull())
    expect(screen.getByText('The answer shows up here.')).toBeTruthy()
    send()
    await screen.findByText('"order"')

    await openSaved('Get me')
    expect(await screen.findByText('"who"')).toBeTruthy()
    expect(screen.queryByText('"order"')).toBeNull()
  })

  it('puts a late answer with its own request', async () => {
    let arrive: (r: api.Response) => void = () => undefined
    vi.spyOn(api, 'sendRequest').mockReturnValue(new Promise((r) => (arrive = r)))
    render(<App />)
    fireEvent.click(screen.getByRole('tab', { name: 'Saved' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open a folder' }))
    await openSaved('Get me')
    await waitFor(() => expect(screen.getByLabelText('Address')).toHaveProperty('value', '{{base}}/headers'))
    send()
    await screen.findByText('Waiting for an answer…')
    await openSaved('Create order')
    await waitFor(() => expect(screen.queryByText('Waiting for an answer…')).toBeNull())
    await act(async () => arrive(answer('{"who":"me"}')))
    expect(screen.queryByText('"who"')).toBeNull()
    await openSaved('Get me')
    expect(await screen.findByText('"who"')).toBeTruthy()
  })
})

describe('cancel', () => {
  it('stops the request and says what that means', async () => {
    let signal: AbortSignal | undefined
    vi.spyOn(api, 'sendRequest').mockImplementation((_s, _e, _c, _x, given) => {
      signal = given
      return new Promise(() => undefined)
    })
    render(<App />)
    address('x.dev/slow')
    send()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('Cancelled. The server may already have received the request.')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(signal?.aborted).toBe(true)
    expect(screen.getByText(/· cancelled/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Send/ })).toHaveProperty('disabled', false)
  })
})

describe('the body', () => {
  const orders = JSON.stringify({ data: [{ id: 1, status: 'paid' }, { id: 2, status: 'Paid' }], total: 2 })
  const show = (body = orders) => render(<BodyView body={body} contentType="application/json" truncated={false} />)
  const find = (text: string) => fireEvent.change(screen.getByLabelText('Find in the answer'), { target: { value: text } })

  it('finds text and steps through the matches', () => {
    const { container } = show()
    find('paid')
    expect(screen.getByText('1 of 2')).toBeTruthy()
    expect(container.querySelector('mark.now')?.textContent).toBe('paid')
    fireEvent.keyDown(screen.getByLabelText('Find in the answer'), { key: 'Enter' })
    expect(container.querySelector('mark.now')?.textContent).toBe('Paid')
    fireEvent.keyDown(screen.getByLabelText('Find in the answer'), { key: 'Enter' })
    expect(screen.getByText('1 of 2')).toBeTruthy()
    find('nothing like this')
    expect(screen.getByText('no match')).toBeTruthy()
  })

  it('folds a part, and opens it again to show a match', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Fold line 2' }))
    expect(screen.getByText('2 items')).toBeTruthy()
    expect(screen.queryByText('"paid"')).toBeNull()
    find('"id": 2')
    expect(screen.queryByText('2 items')).toBeNull()
    expect(screen.getByText('1 of 1')).toBeTruthy()
  })

  it('puts the cursor in the search field with Ctrl F', () => {
    show()
    fireEvent.keyDown(window, { key: 'f', ctrlKey: true })
    expect(document.activeElement).toBe(screen.getByLabelText('Find in the answer'))
  })

  it('copies the whole body, folded or not', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Fold all' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await screen.findByText('Copied')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(JSON.parse(orders), null, 2))
    vi.unstubAllGlobals()
  })

  it('draws only the lines in view when there are many', () => {
    const { container } = show(JSON.stringify(Array.from({ length: 30_000 }, (_, i) => i)))
    expect(container.querySelectorAll('.ln').length).toBeLessThan(200)
    find('29999')
    expect(screen.getByText('1 of 1')).toBeTruthy()
  })
})
