import { describe, expect, it } from 'vitest'
import { isRollingTitleCandidate, rollingTitleConversation } from './rolling-agent-title'

describe('rolling agent title', () => {
  it('rejects replies about the request and keeps titles', () => {
    const verdicts = Object.fromEntries(
      [
        'The coding task appears',
        "There's not enough",
        'There s not enough',
        'I cannot tell which repos you touched from this',
        'This is a conversation about',
        'Could you share more context',
        'Sure, here you go',
        'Fixed the sidebar.',
        'Release notes:',
        'One two three four five six seven eight nine ten',
        '   ',
        'macOS 26 quit flow security fixes',
        'Fix sidebar divider overlap on Windows',
        'I18n fallback for dictation',
        'OK button contrast',
        "What's New dialog",
        'Why is CI red?'
      ].map((title) => [title, isRollingTitleCandidate(title)])
    )
    expect(verdicts).toEqual({
      'The coding task appears': false,
      "There's not enough": false,
      'There s not enough': false,
      'I cannot tell which repos you touched from this': false,
      'This is a conversation about': false,
      'Could you share more context': false,
      'Sure, here you go': false,
      'Fixed the sidebar.': false,
      'Release notes:': false,
      'One two three four five six seven eight nine ten': false,
      '   ': false,
      'macOS 26 quit flow security fixes': true,
      'Fix sidebar divider overlap on Windows': true,
      'I18n fallback for dictation': true,
      'OK button contrast': true,
      "What's New dialog": true,
      'Why is CI red?': true
    })
  })

  it('bounds the model input to the latest turns, one clipped line each', () => {
    const conversation = rollingTitleConversation({
      turns: [
        { prompt: 'First' },
        { prompt: 'Second' },
        { prompt: 'Third\n\n  with   spacing', assistantMessage: 'x'.repeat(5000) },
        { prompt: '   ' },
        { prompt: 'Fourth' },
        { prompt: 'y'.repeat(5000) }
      ]
    })
    const lines = conversation?.recentTurns.split('\n') ?? []
    expect({
      firstPrompt: conversation?.firstPrompt,
      users: lines.filter((line) => line.startsWith('User: ')).map((line) => line.slice(6, 30)),
      longestLine: Math.max(...lines.map((line) => line.length))
    }).toEqual({
      firstPrompt: 'Second',
      users: ['Second', 'Third with spacing', 'Fourth', 'y'.repeat(24)],
      longestLine: 611
    })
  })

  it('has nothing to summarize without a prompt', () => {
    expect(rollingTitleConversation({ openingRequest: 'Audit', turns: [{ prompt: ' ' }] })).toBe(
      null
    )
  })
})
