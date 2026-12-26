import type { CourseMetadata, ScormSettings } from './types.ts';
import { escapeXml, makeManifestIdentifier } from './utils.ts';

export interface ManifestInput {
  metadata: CourseMetadata;
  settings: ScormSettings;
  files: string[];
}

/**
 * Generates an LMS-compliant imsmanifest.xml for SCORM 1.2 or SCORM 2004 (3rd / 4th Edition).
 * Tested against strict rules of Cornerstone OnDemand (CSOD), Absorb LMS, Moodle, and SCORM Cloud.
 */
export function generateImsManifest({ metadata, settings, files }: ManifestInput): string {
  const manifestId = makeManifestIdentifier(metadata.identifier || metadata.title, 'course');
  const orgId = `${manifestId}_org`;
  const itemId = `${manifestId}_item`;
  const resId = `${manifestId}_res`;
  const titleXml = escapeXml(metadata.title.trim() || 'Video Training Course');

  const fileEntriesXml = files
    .map((relPath) => `      <file href="${escapeXml(relPath.replace(/\\/g, '/'))}" />`)
    .join('\n');

  if (settings.scormVersion === '2004-3rd' || settings.scormVersion === '2004-4th') {
    const schemaVersion = settings.scormVersion === '2004-4th' ? '2004 4th Edition' : '2004 3rd Edition';
    const cpVersion = settings.scormVersion === '2004-4th' ? 'CP 1.1.1' : 'CAM 1.3';
    void cpVersion;

    return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${escapeXml(manifestId)}" version="1.0"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd
                      http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd
                      http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd
                      http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd
                      http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>${schemaVersion}</schemaversion>
  </metadata>
  <organizations default="${escapeXml(orgId)}">
    <organization identifier="${escapeXml(orgId)}" adlseq:objectivesGlobalToSystem="false">
      <title>${titleXml}</title>
      <item identifier="${escapeXml(itemId)}" identifierref="${escapeXml(resId)}" isvisible="true">
        <title>${titleXml}</title>
        <imsss:sequencing>
          <imsss:deliveryControls completionSetByContent="true" objectiveSetByContent="true" />
        </imsss:sequencing>
      </item>
      <imsss:sequencing>
        <imsss:controlMode choice="true" flow="true" />
      </imsss:sequencing>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${escapeXml(resId)}" type="webcontent" adlcp:scormType="sco" href="index.html">
${fileEntriesXml}
    </resource>
  </resources>
</manifest>
`;
  }

  // Default: SCORM 1.2 (Universal standard across Cornerstone OnDemand, Absorb LMS, Moodle, Workday, etc.)
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${escapeXml(manifestId)}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd
                      http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd
                      http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="${escapeXml(orgId)}">
    <organization identifier="${escapeXml(orgId)}">
      <title>${titleXml}</title>
      <item identifier="${escapeXml(itemId)}" identifierref="${escapeXml(resId)}" isvisible="true">
        <title>${titleXml}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${escapeXml(resId)}" type="webcontent" adlcp:scormtype="sco" href="index.html">
${fileEntriesXml}
    </resource>
  </resources>
</manifest>
`;
}
