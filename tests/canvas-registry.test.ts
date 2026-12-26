import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import {
  activityRegistry,
  createVisualSkillRegistry,
  VISUAL_NODE_REGISTRATIONS,
  visualSkillRegistry,
} from '../src/ui/canvas/index.ts'

describe('#5A plug-and-play visual & activity registry', () => {
  test('registers client, balancer, and server visual nodes with bilingual accessibility metadata', () => {
    expect(VISUAL_NODE_REGISTRATIONS.map(n => n.kind)).toEqual(['client', 'balancer', 'server'])
    for (const reg of VISUAL_NODE_REGISTRATIONS) {
      expect(reg.accessibleRoleDescription.en.length).toBeGreaterThan(0)
      expect(reg.accessibleRoleDescription.hi.length).toBeGreaterThan(0)
    }
  })

  test('activityRegistry and visualSkillRegistry resolve network-failover out of the box', () => {
    expect(activityRegistry.listIds()).toContain('network-failover')
    const act = activityRegistry.get('network-failover')
    expect(act?.id).toBe('network-failover')
    const drawScene = act!.initialScene('draw')
    expect(drawScene.nodes.find(n => n.id === 'B')?.present).toBe(false)

    expect(visualSkillRegistry.listIds()).toContain('network-failover')
    const skill = visualSkillRegistry.get('network-failover')
    expect(skill?.subject).toBe('system-design')
    expect(skill?.title.en).toContain('Load balancing')
  })

  test('new skills plug into a registry instance with zero changes to core code', () => {
    const customRegistry = createVisualSkillRegistry()
    const inputSchema = z.strictObject({ n: z.number().int().positive() })
    customRegistry.register({
      id: 'custom-demo-skill',
      version: 1,
      subject: 'maths',
      title: { en: 'Demo', hi: 'डेमो' },
      summary: { en: 'Summary', hi: 'सारांश' },
      inputSchema,
      defaultInput: { n: 2 },
      Component: () => null,
      accessibleSummary: (i, locale) => (locale === 'hi' ? `मान ${i.n}` : `Value ${i.n}`),
    })

    expect(customRegistry.listIds()).toEqual(['custom-demo-skill'])
    expect(customRegistry.get('custom-demo-skill')?.version).toBe(1)
    expect(customRegistry.get('unknown-skill')).toBeUndefined()
  })
})
