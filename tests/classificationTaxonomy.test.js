import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CLASSIFICATION_AXES,
  METHODOLOGICAL_FOCUS_TAGS,
  STUDY_DESIGN_TAGS,
  TOPIC_TAGS,
  applyClassificationPrecedence,
  enforceCanonicalCategories,
  namesDialysisModality,
} from '../lib/classificationTaxonomy.js'

test('taxonomy axes expose every canonical tag exactly once', () => {
  const all = CLASSIFICATION_AXES.flatMap((axis) => axis.tags)
  assert.equal(all.length, TOPIC_TAGS.size + STUDY_DESIGN_TAGS.size + METHODOLOGICAL_FOCUS_TAGS.size)
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual(CLASSIFICATION_AXES.map((axis) => axis.key), ['topics', 'studyDesign', 'methodologicalFocus'])
})

test('living kidney donation is a topic tag beside kidney transplantation', () => {
  assert.ok(TOPIC_TAGS.has('Living Kidney Donation'))
  const topics = [...TOPIC_TAGS]
  assert.equal(topics.indexOf('Living Kidney Donation'), topics.indexOf('Kidney Transplantation') + 1)
  const cleaned = enforceCanonicalCategories({
    topics: ['Living Kidney Donation', 'Hypertension'],
    studyDesign: ['Observational Study'],
    methodologicalFocus: ['Administrative Data'],
  })
  assert.deepEqual(cleaned.topics, ['Living Kidney Donation', 'Hypertension'])
})

test('enforceCanonicalCategories moves misplaced tags and drops unknown ones', () => {
  const cleaned = enforceCanonicalCategories({
    topics: ['Observational Study', 'Hemodialysis', 'Made Up'],
    studyDesign: ['Survey Research'],
    methodologicalFocus: ['Acute Kidney Injury'],
    exclude: 'true',
  })
  assert.deepEqual(cleaned, {
    topics: ['Hemodialysis', 'Acute Kidney Injury'],
    studyDesign: ['Observational Study'],
    methodologicalFocus: ['Survey Research'],
    exclude: false,
  })
})

test('precedence drops general CKD when a specific cause or modality tag is present', () => {
  const result = applyClassificationPrecedence({
    topics: ['Chronic Kidney Disease', 'Glomerular Disease'],
    studyDesign: ['Observational Study'],
    methodologicalFocus: [],
    exclude: false,
  })
  assert.deepEqual(result.topics, ['Glomerular Disease'])
})

test('precedence keeps general CKD when no superseding topic is present', () => {
  const result = applyClassificationPrecedence({
    topics: ['Chronic Kidney Disease', 'Acute Kidney Injury', 'Cardiovascular Disease'],
    studyDesign: [],
    methodologicalFocus: [],
    exclude: false,
  })
  assert.deepEqual(result.topics, ['Chronic Kidney Disease', 'Acute Kidney Injury', 'Cardiovascular Disease'])
})

test('precedence treats survey research as an observational design', () => {
  const result = applyClassificationPrecedence({
    topics: [],
    studyDesign: ['Qualitative Study'],
    methodologicalFocus: ['Survey Research'],
    exclude: false,
  })
  assert.deepEqual(result.studyDesign, ['Qualitative Study', 'Observational Study'])
  assert.deepEqual(result.methodologicalFocus, ['Survey Research'])
})

test('namesDialysisModality reads the modality from the paper text', () => {
  assert.equal(namesDialysisModality('Patients With Kidney Failure Treated With Maintenance Dialysis'), false)
  assert.equal(namesDialysisModality('Dialysis patients receiving anti-PD-1 therapy'), false)
  assert.equal(namesDialysisModality(''), false)
  assert.equal(namesDialysisModality('Personalised cooler dialysate for patients receiving maintenance haemodialysis'), true)
  assert.equal(namesDialysisModality('Online hemodiafiltration and mortality'), true)
  assert.equal(namesDialysisModality('Technique survival on Peritoneal Dialysis'), true)
  assert.equal(namesDialysisModality('Outcomes in hemodialyzed patients'), true)
  assert.equal(namesDialysisModality('Patients en hémodialyse ou en dialyse péritonéale'), true)
  // Meeting abstracts use the abbreviations without spelling them out.
  assert.equal(namesDialysisModality('Objective tolerability of HD in the most challenging patients'), true)
  assert.equal(namesDialysisModality('The AWAK PD is a wearable sorbent-based device'), true)
  assert.equal(namesDialysisModality('Dialysis patients receiving PD-L1 inhibitors'), false)
})

test('precedence gives both dialysis tags when the paper names no modality', () => {
  const unnamed = { dialysisModalityNamed: false }
  assert.deepEqual(
    applyClassificationPrecedence({ topics: ['Hemodialysis', 'Bone Health'] }, unnamed).topics,
    ['Hemodialysis', 'Bone Health', 'Peritoneal Dialysis']
  )
  assert.deepEqual(
    applyClassificationPrecedence({ topics: ['Peritoneal Dialysis'] }, unnamed).topics,
    ['Peritoneal Dialysis', 'Hemodialysis']
  )
  // The pair replaces general CKD like any modality tag.
  assert.deepEqual(
    applyClassificationPrecedence({ topics: ['Chronic Kidney Disease', 'Hemodialysis'] }, unnamed).topics,
    ['Hemodialysis', 'Peritoneal Dialysis']
  )
})

test('precedence never creates a dialysis tag and leaves a named modality alone', () => {
  // "Not on dialysis" and dialysis-treated acute kidney injury score neither tag: still neither.
  assert.deepEqual(
    applyClassificationPrecedence({ topics: ['Acute Kidney Injury', 'Health Systems'] }, { dialysisModalityNamed: false }).topics,
    ['Acute Kidney Injury', 'Health Systems']
  )
  assert.deepEqual(
    applyClassificationPrecedence({ topics: ['Hemodialysis'] }, { dialysisModalityNamed: true }).topics,
    ['Hemodialysis']
  )
  // Without the paper's text the rule is skipped, as on evaluation runs stored before it.
  assert.deepEqual(applyClassificationPrecedence({ topics: ['Hemodialysis'] }).topics, ['Hemodialysis'])
})
