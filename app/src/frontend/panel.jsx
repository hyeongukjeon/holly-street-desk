import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, Strong, xcss } from '@forge/react';

import { invoke } from '@forge/bridge';

const labelCol = xcss({ width: '96px' });

const CREW_APPEARANCE = { 'Electrical crew': 'moved', Dispatch: 'removed' };

function Row({ label, children }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Box xcss={labelCol}>
        <Text color="color.text.subtle">{label}</Text>
      </Box>
      {children}
    </Inline>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => invoke('getTriage').then(setData);
  useEffect(() => {
    load();
  }, []);

  const rerun = async () => {
    setBusy(true);
    await invoke('retriage');
    await load();
    setBusy(false);
  };

  if (!data) return <Spinner label="Loading triage" />;
  const t = data.triage;
  if (!t)
    return (
      <Stack space="space.100">
        <Text>Holly has not triaged this report yet. Triage runs a few seconds after a report is created.</Text>
        <Button onClick={rerun} isDisabled={busy}>
          Triage now
        </Button>
      </Stack>
    );

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance="inprogress">{t.category}</Lozenge>
        <Lozenge appearance={CREW_APPEARANCE[t.crew] || 'success'}>{t.crew}</Lozenge>
        {t.duplicateOf && <Lozenge appearance="removed">Duplicate</Lozenge>}
      </Inline>

      {t.duplicateOf && (
        <SectionMessage appearance="information" title={`Duplicate of ${t.duplicateOf}`}>
          <Text>Same asset, same problem, reported within 7 days. The reporter was told and linked to the open report.</Text>
        </SectionMessage>
      )}
      {t.questions?.length > 0 && (
        <SectionMessage appearance="warning" title="Waiting for the reporter">
          {t.questions.map((q) => (
            <Text key={q}>{q}</Text>
          ))}
        </SectionMessage>
      )}

      <Stack space="space.050">
        <Row label="Block">
          <Text>
            {t.block ? (
              <>
                <Strong>{t.block}</Strong> {t.street}
                {data.block?.streetKo ? ` (${data.block.streetKo})` : ''}
              </>
            ) : (
              'Unknown'
            )}
          </Text>
        </Row>
        <Row label="Asset">
          <Text>{t.asset ? `${t.asset} · ${t.assetType}${t.assetObjectKey ? ` · Assets ${t.assetObjectKey}` : ''}` : 'None matched'}</Text>
        </Row>
        <Row label="Found by">
          <Text>{t.locationMethod.replace(/-/g, ' ')}</Text>
        </Row>
        {t.related?.length > 0 && (
          <Row label="Same block">
            <Text>{t.related.join(', ')}</Text>
          </Row>
        )}
        {data.blockNote && (
          <Row label="Block trend">
            <Text>
              {data.blockNote.last30} reports in the last 30 days (previous 30: {data.blockNote.prev30}), {data.blockNote.open} open
            </Text>
          </Row>
        )}
      </Stack>

      {data.blockNote?.patterns?.length > 0 && (
        <SectionMessage appearance="discovery" title="Patterns on this block">
          <Text>{data.blockNote.patterns.join(' · ')}. See Holly: fix order & patterns.</Text>
        </SectionMessage>
      )}

      {data.fix && (
        <SectionMessage appearance={data.fix.after.reports < data.fix.before.reports ? 'success' : 'information'} title="Before / after this fix">
          <Text>
            {data.fix.subject}: {data.fix.before.reports} reports in the {data.fix.windowDays} days before the fix, {data.fix.after.reports} in the {data.fix.after.daysObserved} days after.
          </Text>
          {data.fix.note && <Text>{data.fix.note}</Text>}
          <Text color="color.text.subtle">Observational data, not proof of cause.</Text>
        </SectionMessage>
      )}

      <Inline space="space.100">
        <Button appearance="subtle" onClick={rerun} isDisabled={busy}>
          {busy ? 'Re-running…' : 'Re-run triage'}
        </Button>
      </Inline>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
