import assert from 'node:assert/strict';
import test from 'node:test';
import { generateImsManifest } from '../src/core/manifest.ts';
import { DEFAULT_SCORM_SETTINGS } from '../src/core/types.ts';

test('SCORM 1.2 manifest uses lowercase adlcp:scormtype="sco" and XML-safe identifiers', () => {
  const xml = generateImsManifest({
    metadata: {
      title: '2026 Q&A: Workplace Safety <Part 1>',
      identifier: '2026-qa-safety',
    },
    settings: {
      ...DEFAULT_SCORM_SETTINGS,
      scormVersion: '1.2',
    },
    files: ['index.html', 'player.js', 'media/video.mp4'],
  });

  // Identifier must start with a letter for strict CSOD XSD validation
  assert.match(xml, /<manifest identifier="course_2026_qa_safety"/);
  assert.match(xml, /<schemaversion>1\.2<\/schemaversion>/);
  assert.match(xml, /adlcp:scormtype="sco"/);
  assert.match(xml, /2026 Q&amp;A: Workplace Safety &lt;Part 1&gt;/);
  assert.match(xml, /<file href="media\/video\.mp4" \/>/);
});

test('SCORM 2004 3rd & 4th Edition manifests use camelCase adlcp:scormType="sco"', () => {
  const xml3 = generateImsManifest({
    metadata: { title: 'Cybersecurity Basics', identifier: 'cyber' },
    settings: { ...DEFAULT_SCORM_SETTINGS, scormVersion: '2004-3rd' },
    files: ['index.html', 'media/video.mp4'],
  });

  assert.match(xml3, /<schemaversion>2004 3rd Edition<\/schemaversion>/);
  assert.match(xml3, /adlcp:scormType="sco"/);
  assert.match(xml3, /completionSetByContent="true"/);

  const xml4 = generateImsManifest({
    metadata: { title: 'Cybersecurity Basics', identifier: 'cyber' },
    settings: { ...DEFAULT_SCORM_SETTINGS, scormVersion: '2004-4th' },
    files: ['index.html', 'media/video.mp4'],
  });
  assert.match(xml4, /<schemaversion>2004 4th Edition<\/schemaversion>/);
});
