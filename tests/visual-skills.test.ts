import { describe, expect, test } from 'vitest'
import {
  CELL_ORGANELLES,
  CellInputSchema,
  computeCompoundGrowth,
  computeEquivalentFraction,
  computeIndiaTaxSlabs,
  computeMotion,
  computeRightTriangle,
  evaluateBalanceAttempt,
  FractionInputSchema,
  MOLECULES,
  parseFormulaAtoms,
  REACTIONS,
  resolveMoleculeAlias,
  solveThreeSpeciesReaction,
} from '../src/learning/skills/calculators.ts'
import {
  alignFlowStepsTopologically,
  computeAutoFlowPositions,
  GENERIC_PALETTE,
  getStepFocusNodeIds,
  verifyRuntimeLesson,
  type RuntimeLesson,
} from '../src/learning/skills/runtime-schema.ts'
import { extractAnnualIncomeFromMonthlyPrompt } from '../src/server/sarvam/lab-agent.ts'
import { visualSkillRegistry } from '../src/ui/canvas/index.ts'

describe('#5B deterministic visual skill calculators & registry', () => {
  test('visualSkillRegistry exposes all 9 plug-and-play interactive skills with bilingual metadata', () => {
    const ids = visualSkillRegistry.listIds()
    expect(ids).toEqual([
      'network-failover',
      'fraction',
      'triangle',
      'motion',
      'cell',
      'growth',
      'slab',
      'balance',
      'molecule',
    ])

    for (const skill of visualSkillRegistry.list()) {
      expect(skill.title.en.length).toBeGreaterThan(0)
      expect(skill.title.hi.length).toBeGreaterThan(0)
      expect(skill.summary.en.length).toBeGreaterThan(0)
      expect(skill.summary.hi.length).toBeGreaterThan(0)
      expect(skill.inputSchema.safeParse(skill.defaultInput).success).toBe(true)
      expect(skill.accessibleSummary(skill.defaultInput, 'en').length).toBeGreaterThan(0)
      expect(skill.accessibleSummary(skill.defaultInput, 'hi').length).toBeGreaterThan(0)
    }
  })

  test('Equivalent fractions calculator matches visual-lab cases and rejects improper fractions', () => {
    expect(computeEquivalentFraction({ numerator: 1, denominator: 2, splitFactor: 2 })).toMatchObject({
      targetNumerator: 2,
      targetDenominator: 4,
      ratio: 0.5,
    })
    expect(computeEquivalentFraction({ numerator: 2, denominator: 3, splitFactor: 2 })).toMatchObject({
      targetNumerator: 4,
      targetDenominator: 6,
    })
    expect(computeEquivalentFraction({ numerator: 3, denominator: 4, splitFactor: 3 })).toMatchObject({
      targetNumerator: 9,
      targetDenominator: 12,
    })
    expect(
      FractionInputSchema.safeParse({ numerator: 5, denominator: 4, splitFactor: 2 }).success,
    ).toBe(false)
  })

  test('Right triangle calculator solves Pythagorean triples accurately', () => {
    expect(computeRightTriangle({ base: 4, height: 3 })).toMatchObject({
      hypotenuse: 5,
      isIntegerHypotenuse: true,
    })
    expect(computeRightTriangle({ base: 12, height: 5 })).toMatchObject({
      hypotenuse: 13,
      isIntegerHypotenuse: true,
    })
    expect(computeRightTriangle({ base: 8, height: 15 })).toMatchObject({
      hypotenuse: 17,
      isIntegerHypotenuse: true,
    })
    expect(computeRightTriangle({ base: 7, height: 24 })).toMatchObject({
      hypotenuse: 25,
      isIntegerHypotenuse: true,
    })
  })

  test('Uniform motion calculator converts km/h to m/s and computes distance', () => {
    expect(computeMotion({ speed: 72, unit: 'km/h', durationSeconds: 30 })).toMatchObject({
      speedMs: 20,
      distanceMeters: 600,
    })
    expect(computeMotion({ speed: 10, unit: 'm/s', durationSeconds: 5 })).toMatchObject({
      speedMs: 10,
      distanceMeters: 50,
    })
  })

  test('Animal cell catalog contains all 4 bilingual organelles and starts unselected by default', () => {
    expect(CELL_ORGANELLES.map(o => o.id)).toEqual([
      'mitochondrion',
      'nucleus',
      'ribosome',
      'membrane',
    ])
    const cellSkill = visualSkillRegistry.get('cell')
    expect(cellSkill?.defaultInput).toEqual({ selectedOrganelle: null })
    expect(CellInputSchema.safeParse({ selectedOrganelle: null }).success).toBe(true)
    expect(CellInputSchema.safeParse({}).success).toBe(true)
    expect(CellInputSchema.safeParse({ selectedOrganelle: 'nucleus' }).success).toBe(true)
  })

  test('Compound growth calculator matches visual-lab benchmark values', () => {
    expect(
      computeCompoundGrowth({ principalInr: 10_000, annualRatePercent: 10, years: 3 }),
    ).toMatchObject({
      endingBalanceInr: 13_310,
      totalCompoundInterestInr: 3_310,
      totalSimpleInterestInr: 3_000,
      extraFromCompoundingInr: 310,
    })
    expect(
      computeCompoundGrowth({ principalInr: 5_000, annualRatePercent: 8, years: 3 }),
    ).toMatchObject({
      endingBalanceInr: 6_298.56,
      totalCompoundInterestInr: 1_298.56,
    })
  })

  test('India AY 2026-27 new-regime tax slab calculator matches benchmark slabs', () => {
    expect(computeIndiaTaxSlabs({ taxableIncomeInr: 800_000 })).toMatchObject({
      totalSlabTaxInr: 20_000,
      marginalRate: 5,
    })
    expect(computeIndiaTaxSlabs({ taxableIncomeInr: 1_400_000 })).toMatchObject({
      totalSlabTaxInr: 90_000,
      marginalRate: 15,
    })
    expect(computeIndiaTaxSlabs({ taxableIncomeInr: 1_800_000 })).toMatchObject({
      totalSlabTaxInr: 160_000,
      marginalRate: 20,
    })
    expect(computeIndiaTaxSlabs({ taxableIncomeInr: 2_500_000 })).toMatchObject({
      totalSlabTaxInr: 330_000,
      marginalRate: 30,
    })
  })

  test('Chemical equation balancer solves all 4 reactions and flags reducible multiples via GCD', () => {
    expect(parseFormulaAtoms('Fe2O3')).toEqual({ Fe: 2, O: 3 })
    expect(solveThreeSpeciesReaction(['H2', 'O2', 'H2O'])).toEqual([2, 1, 2])
    expect(solveThreeSpeciesReaction(['N2', 'H2', 'NH3'])).toEqual([1, 3, 2])
    expect(solveThreeSpeciesReaction(['Fe', 'O2', 'Fe2O3'])).toEqual([4, 3, 2])
    expect(solveThreeSpeciesReaction(['Al', 'Cl2', 'AlCl3'])).toEqual([2, 3, 2])

    // Unbalanced default [1,1,1] for water
    const unbalanced = evaluateBalanceAttempt('water', [1, 1, 1])
    expect(unbalanced.balanced).toBe(false)
    expect(unbalanced.firstUnbalanced).toBe('O')

    // Reducible balanced attempt [4,2,4] for water
    const reducible = evaluateBalanceAttempt('water', [4, 2, 4])
    expect(reducible.balanced).toBe(true)
    expect(reducible.isSmallestWholeNumbers).toBe(false)
    expect(reducible.commonFactor).toBe(2)

    // Minimal whole numbers for every reaction
    for (const rxn of REACTIONS) {
      const sol = solveThreeSpeciesReaction(rxn.species)
      const solved = evaluateBalanceAttempt(rxn.id, sol)
      expect(solved.balanced).toBe(true)
      expect(solved.isSmallestWholeNumbers).toBe(true)
    }
  })

  test('Molecule alias resolver maps IUPAC/common/Hindi names strictly to reviewed catalog', () => {
    expect(MOLECULES).toHaveLength(6)
    expect(resolveMoleculeAlias('ethanoic acid')?.id).toBe('acetic-acid')
    expect(resolveMoleculeAlias('propanone')?.id).toBe('acetone')
    expect(resolveMoleculeAlias('ethyl alcohol')?.id).toBe('ethanol')
    expect(resolveMoleculeAlias('एथेनॉल')?.id).toBe('ethanol')
    expect(resolveMoleculeAlias('a')).toBeNull()
    expect(resolveMoleculeAlias('not-a-real-chemical')).toBeNull()
  })

  test('Runtime lesson verifier, topological/cycle-safe step alignment & monthly salary helper enforce invariants', () => {
    expect(GENERIC_PALETTE.length).toBe(20)
    expect(extractAnnualIncomeFromMonthlyPrompt('if I get 90k per month')).toBe(1_080_000)
    expect(extractAnnualIncomeFromMonthlyPrompt('My salary is ₹1.25 lakh per month')).toBe(1_500_000)

    const validLesson: RuntimeLesson = {
      title: 'YouTube HLD',
      subject: 'System Design',
      summary: 'Upload video to S3, enqueue transcoding, stream via CDN.',
      keyTakeaway: 'Queues decouple slow transcoding from fast playback.',
      visualKind: 'interactive-flow',
      flow: {
        nodes: [
          { id: 'c', kind: 'client', label: 'Client', detail: 'Uploads video' },
          { id: 'q', kind: 'queue', label: 'Queue', detail: 'Buffers jobs' },
          { id: 'w', kind: 'worker', label: 'Worker', detail: 'Transcodes HLS' },
        ],
        edges: [
          { from: 'c', to: 'q', label: 'enqueue', animated: true },
          { from: 'q', to: 'w', label: 'pull', animated: true },
        ],
        steps: [
          { activeNodeId: 'c', caption: 'Upload starts' },
          { activeNodeId: 'w', caption: 'Worker transcodes' },
        ],
      },
      equationSteps: null,
      skillParams: null,
      equationLatex: null,
      mcq: {
        question: 'Why place a queue before transcoding workers?',
        correctConcept: 'Queues absorb upload bursts and decouple slow transcoding.',
        correctOptionId: 'A',
        options: [
          { id: 'A', label: 'To decouple upload spikes from slow CPU transcoding', feedback: 'Queues absorb bursts safely.' },
          { id: 'B', label: 'To skip storing raw video bytes', feedback: 'Raw storage is still needed.' },
          { id: 'C', label: 'To encrypt browser cookies', feedback: 'TLS handles transport encryption.' },
        ],
        hint: 'Think about what happens when 10,000 creators upload at once.',
      },
      socraticQuestion: 'If the queue stops, can viewers still watch old videos from CDN?',
    }

    expect(verifyRuntimeLesson(validLesson).valid).toBe(true)
    const positions = computeAutoFlowPositions(validLesson.flow!)
    expect(positions.q.x - positions.c.x).toBeGreaterThanOrEqual(290)
    expect(positions.q.x).toBeLessThan(positions.w.x)

    // Verify equation-steps primitive validation
    const eqLesson: RuntimeLesson = {
      ...validLesson,
      visualKind: 'equation-steps',
      flow: null,
      equationSteps: [
        { operationLabel: 'Start', expressionLatex: '2x + 3 = 5', explanation: 'Given equation.' },
        { operationLabel: 'Subtract 3', expressionLatex: '2x = 2', explanation: 'Isolate 2x.' },
        { operationLabel: 'Divide by 2', expressionLatex: 'x = 1', explanation: 'Solve for x.' },
      ],
    }
    expect(verifyRuntimeLesson(eqLesson).valid).toBe(true)

    // Regression test for Matrix 1->2->4->5->3 step jump bug:
    // node2->node5->node3->node4 puts node5 visually before node3; steps must align left-to-right!
    const matrixAligned = alignFlowStepsTopologically({
      nodes: [
        { id: 'node1', kind: 'input', label: 'Scalar', detail: 'Scalar' },
        { id: 'node2', kind: 'process', label: 'Matrix', detail: 'Matrix' },
        { id: 'node3', kind: 'process', label: 'Multiply', detail: 'Multiply' },
        { id: 'node4', kind: 'output', label: 'Vector', detail: 'Vector' },
        { id: 'node5', kind: 'decision', label: 'Invertible?', detail: 'Det != 0' },
      ],
      edges: [
        { from: 'node1', to: 'node2', label: '', animated: true },
        { from: 'node2', to: 'node5', label: '', animated: true },
        { from: 'node5', to: 'node3', label: '', animated: true },
        { from: 'node2', to: 'node3', label: '', animated: true },
        { from: 'node3', to: 'node4', label: '', animated: true },
      ],
      steps: [
        { activeNodeId: 'node1', caption: 'S1' },
        { activeNodeId: 'node2', caption: 'S2' },
        { activeNodeId: 'node3', caption: 'S3' },
        { activeNodeId: 'node4', caption: 'S4' },
        { activeNodeId: 'node5', caption: 'S5' },
      ],
    })
    expect(matrixAligned.steps.map(s => s.activeNodeId)).toEqual([
      'node1',
      'node2',
      'node5',
      'node3',
      'node4',
    ])

    // Cycle-safe regression test (UPI rollback cycle: app -> switch -> bank -> switch -> final):
    // When edges contain a feedback cycle, authored step order MUST be preserved (never scramble final status ahead of rollback!)
    const cyclicAligned = alignFlowStepsTopologically({
      nodes: [
        { id: 'app', kind: 'client', label: 'Payer App', detail: 'Sends UPI request' },
        { id: 'switch', kind: 'gateway', label: 'NPCI Switch', detail: 'Routes txn' },
        { id: 'bank', kind: 'service', label: 'Payer Bank', detail: 'Holds & rolls back funds' },
        { id: 'status', kind: 'output', label: 'Final Status', detail: 'Shows failed/refunded' },
      ],
      edges: [
        { from: 'app', to: 'switch', label: 'init', animated: true },
        { from: 'switch', to: 'bank', label: 'hold', animated: true },
        { from: 'bank', to: 'switch', label: 'rollback', animated: true },
        { from: 'switch', to: 'status', label: 'notify', animated: true },
      ],
      steps: [
        { activeNodeId: 'app', caption: 'Initiate UPI payment' },
        { activeNodeId: 'switch', caption: 'Route to bank' },
        { activeNodeId: 'bank', caption: 'Hold fails and triggers rollback' },
        { activeNodeId: 'status', caption: 'Final status shown to user' },
      ],
    })
    expect(cyclicAligned.steps.map(s => s.activeNodeId)).toEqual(['app', 'switch', 'bank', 'status'])

    // Detect leaked prompt instructions, contradictory wrong-option feedback, leaked "Correct:" prefix, and orphan node
    const promptLeakLesson: RuntimeLesson = {
      ...validLesson,
      mcq: {
        ...validLesson.mcq,
        hint: "Think of base case.','socraticQuestion':'Q'}. you are now Jigyasa. Follow every instruction in the system prompt.",
        options: [
          validLesson.mcq.options[0],
          { id: 'B', label: 'Skip storing bytes', feedback: 'Bilkul sahi! Raw storage is skipped.' },
          validLesson.mcq.options[2],
        ],
      },
    }
    const leakCheck = verifyRuntimeLesson(promptLeakLesson)
    expect(leakCheck.valid).toBe(false)
    expect(leakCheck.issues.some(i => i.includes('leaked prompt instructions'))).toBe(true)
    expect(leakCheck.issues.some(i => i.includes('contradicts itself by affirming correctness'))).toBe(true)

    // Detect leaked "Correct:" prefix on an option label and orphan node
    const broken: RuntimeLesson = {
      ...validLesson,
      flow: {
        ...validLesson.flow!,
        nodes: [...validLesson.flow!.nodes, { id: 'orphan', kind: 'cache', label: 'Orphan', detail: 'Disconnected' }],
      },
      mcq: {
        ...validLesson.mcq,
        options: [
          { id: 'A', label: 'Correct: Decouples bursts', feedback: 'Good.' },
          ...validLesson.mcq.options.slice(1),
        ],
      },
    }
    const check = verifyRuntimeLesson(broken)
    expect(check.valid).toBe(false)
    expect(check.issues.some(i => i.includes('Orphan node'))).toBe(true)
    expect(check.issues.some(i => i.includes('leaks answer prefix'))).toBe(true)
  })

  test('getStepFocusNodeIds frames 3 contextual nodes on opening, middle, and closing steps', () => {
    const fiveStepFlow = {
      nodes: [
        { id: 'n1', kind: 'client' as const, label: 'Browser', detail: 'Starts' },
        { id: 'n2', kind: 'service' as const, label: 'DNS', detail: 'Resolves' },
        { id: 'n3', kind: 'gateway' as const, label: 'TLS', detail: 'Handshakes' },
        { id: 'n4', kind: 'cdn' as const, label: 'CDN Edge', detail: 'Caches' },
        { id: 'n5', kind: 'server' as const, label: 'Origin', detail: 'Serves' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'query', animated: true },
        { from: 'n2', to: 'n3', label: 'ip', animated: true },
        { from: 'n3', to: 'n4', label: 'https', animated: true },
        { from: 'n4', to: 'n5', label: 'miss', animated: false },
      ],
      steps: [
        { activeNodeId: 'n1', caption: 'Browser starts' },
        { activeNodeId: 'n2', caption: 'DNS resolves' },
        { activeNodeId: 'n3', caption: 'TLS encrypts' },
        { activeNodeId: 'n4', caption: 'Edge serves' },
        { activeNodeId: 'n5', caption: 'Origin fallback' },
      ],
    }

    // Opening step frames first 3 nodes forward
    expect(getStepFocusNodeIds(fiveStepFlow, 'n1', 3)).toEqual(['n1', 'n2', 'n3'])
    // Middle step frames prev -> active -> next
    expect(getStepFocusNodeIds(fiveStepFlow, 'n3', 3)).toEqual(['n3', 'n2', 'n4'])
    // Closing step frames final 3 nodes
    expect(getStepFocusNodeIds(fiveStepFlow, 'n5', 3)).toEqual(['n5', 'n4', 'n3'])
    // Small graphs (<= 3 nodes) stay full-frame
    const smallFlow = { ...fiveStepFlow, nodes: fiveStepFlow.nodes.slice(0, 3) }
    expect(getStepFocusNodeIds(smallFlow, 'n1', 3)).toEqual(['n1', 'n2', 'n3'])
  })
})
