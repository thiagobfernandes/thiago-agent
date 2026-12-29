import { TaskProgressNarrator } from './task-progress.narrator.js'

describe('TaskProgressNarrator', () => {
  it('joins who finished with who starts in one message', async () => {
    const send = vi.fn()
    const narrator = new TaskProgressNarrator(send, 'ORB-001')

    narrator.hold('Developer terminou')
    narrator.hold(undefined)
    await narrator.tell('Reviewer começou')

    expect(send.mock.calls).toEqual([['[ORB-001] Developer terminou\nReviewer começou']])
  })

  it('sends what is held once and nothing when there is nothing to say', async () => {
    const send = vi.fn()
    const narrator = new TaskProgressNarrator(send)
    narrator.hold('fim')
    await narrator.flush()
    await narrator.flush()
    expect(send.mock.calls).toEqual([['fim']])
  })
})
