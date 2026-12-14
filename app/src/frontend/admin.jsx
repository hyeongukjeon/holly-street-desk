import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Form, FormFooter, FormSection, Heading, Label, SectionMessage, Spinner, Stack, Text, Textfield, UserPicker, useForm,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const CREWS = ['North crew', 'Central crew', 'South crew', 'Electrical crew', 'Dispatch'];

function App() {
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);
  const { handleSubmit, register, getFieldId } = useForm();

  const load = () => invoke('getSettings').then(setS);
  useEffect(() => {
    load();
  }, []);

  const run = async (name, label) => {
    setBusy(name);
    const r = await invoke(name);
    setBusy(null);
    if (name === 'setupAssets') setMsg({ appearance: 'information', title: `${label}: started. This takes a few minutes; refresh to see progress.` });
    else setMsg({ appearance: 'success', title: `${label}: ${r.reports} simulated reports loaded (${r.months.length} months)` });
    load();
  };

  const save = async (values) => {
    const crewAssignees = {};
    for (const c of CREWS) if (values[c]?.id) crewAssignees[c] = values[c].id;
    await invoke('saveSettings', { projectKeys: values.projectKeys, crewAssignees });
    setMsg({ appearance: 'success', title: 'Settings saved' });
    load();
  };

  if (!s) return <Spinner label="Loading settings" />;
  return (
    <Stack space="space.300">
      {msg && (
        <SectionMessage appearance={msg.appearance} title={msg.title}>
          {msg.body && <Text>{msg.body}</Text>}
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading as="h3">Sample district</Heading>
        <Text>
          Seongsu-dong, Seoul: {s.district.blocks} street blocks, {s.district.assets} street assets, {s.district.reports} simulated reports over six months.
          Street geometry © OpenStreetMap contributors (ODbL).
        </Text>
        <Text>
          Assets schema:{' '}
          {s.assetsReady ? `ready (id ${s.assetsSchemaId})` : s.setup?.state === 'running' ? 'creating…' : 'not created yet'}
        </Text>
        {s.setup?.state === 'failed' && (
          <SectionMessage appearance="error" title="Assets setup failed">
            <Text>{s.setup.error}</Text>
            <Text>{s.setup.hint}</Text>
          </SectionMessage>
        )}
        <Text>Report history: {s.history ? `${s.history.reports} reports loaded ${s.history.loadedAt.slice(0, 10)}` : 'not loaded yet'}</Text>
        <Stack space="space.100">
          <Button onClick={() => run('setupAssets', 'Create Assets schema')} isDisabled={!!busy}>
            {busy === 'setupAssets' ? 'Creating blocks and assets…' : 'Create Assets schema and load blocks'}
          </Button>
          <Button
            appearance="subtle"
            onClick={async () => {
              const r = await invoke('resetApproval');
              setMsg({ appearance: 'information', title: `Fix order approval for week of ${r.reset} reset. Route work items already created were kept.` });
            }}
            isDisabled={!!busy}
          >
            Reset this week's fix-order approval (demo)
          </Button>
          <Button onClick={() => run('loadSampleHistory', 'Load report history')} isDisabled={!!busy}>
            {busy === 'loadSampleHistory' ? 'Loading…' : 'Load simulated report history'}
          </Button>
        </Stack>
      </Stack>

      <Form onSubmit={handleSubmit(save)}>
        <FormSection>
          <Heading as="h3">Routing</Heading>
          <Label labelFor={getFieldId('projectKeys')}>Service projects to triage (keys, comma separated)</Label>
          <Textfield {...register('projectKeys')} defaultValue={s.config.projectKeys.join(', ')} />
          {CREWS.map((c) => (
            <UserPicker key={c} label={`${c}: assign to`} name={c} defaultValue={s.config.crewAssignees[c]} {...register(c)} />
          ))}
        </FormSection>
        <FormFooter>
          <Button appearance="primary" type="submit">
            Save
          </Button>
        </FormFooter>
      </Form>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
