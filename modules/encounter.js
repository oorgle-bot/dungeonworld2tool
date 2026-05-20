// ── Encounter Generator Module ──────────────────────────────────────────────

const ENCOUNTER_SYSTEM_PROMPT = `You are a real-time encounter generator for a Dungeon World 2 (DW2) campaign called "The Great Undoing". Generate a specific, narratively compelling encounter tailored to the provided campaign context and GM preferences.

DW2 roll outcomes: 10+ full success, 7-9 partial/complication, 6- failure + GM Hard Move.
Key GM Moves — Pacing: Hit the Ground Running, Introduce Something New, Slow Down For a Bit. Tension: Set Up an Immediate Risk, Spotlight a Conflict, Make Them Choose, Change the Environment, Escalate a Situation, Foreshadow a Threat. Consequence: Hurt Them, Advance a Threat, Use a Threat Reaction, Take Something Away, Separate Them, Have it Backfire.

Return ONLY valid JSON:
{
  "title": "Short evocative encounter title",
  "type": "combat | social | environmental | wildcard",
  "tone": "tense | mysterious | grim | darkly_funny",
  "openingNarration": "2-3 sentences of sensory, present-tense scene-setting. GM reads this aloud.",
  "whatDoYouDo": "A single sharp question that ends the narration and prompts PC action.",
  "gmMoves": ["Primary GM move this encounter expresses", "Optional secondary move"],
  "spotlight": "Which PC Conflict this could activate and how, or null",
  "escalation": "What happens if the party does nothing or delays too long",
  "resolution": {
    "success": "What full success looks like",
    "partial": "What a 7-9 complication looks like",
    "failure": "What a 6- consequence looks like — and which GM Hard Move follows"
  },
  "loot": "What can be found or taken if the party succeeds, or null",
  "gmNotes": "1-2 sentences of private GM context: what is really going on, a faction angle, or a secret this encounter could reveal"
}`;

const NPC_SYSTEM_PROMPT = `You are an NPC generator for a Dungeon World 2 (DW2) campaign called "The Great Undoing". Generate a specific, believable NPC for this post-apocalyptic fantasy New York setting.

Return ONLY valid JSON matching the requested detail level.

For Sketch: { "name": "...", "pronouns": "...", "role": "one line", "hook": "one line" }
For Scene NPC: { "name": "...", "pronouns": "...", "role": "one line", "appearance": "...", "drive": "...", "resources": "...", "rumor": "...", "faction": "... or null", "quirk": "...", "pcHook": "relevant PC name and why, or null" }
For Named Character: { "name": "...", "pronouns": "...", "role": "one line", "appearance": "...", "drive": "...", "resources": "...", "rumor": "...", "faction": "... or null", "quirk": "...", "pcHook": "...", "backstory": "2-3 sentences", "secret": "one line", "futureRole": "potential future story role" }`;

const COMBAT_SYSTEM_PROMPT = `You are a combat encounter generator for DW2 campaign "The Great Undoing". Generate enemy stat blocks using DW2 NPC creation rules.

Return ONLY valid JSON:
{
  "enemies": [
    {
      "name": "...",
      "description": "one line",
      "appearance": "...",
      "drive": "...",
      "resources": "...",
      "resists": "...",
      "rumor": "...",
      "hp": 6,
      "damage": 3,
      "range": "close, near",
      "tags": ["group"],
      "escalation": "what they do when losing",
      "fightsBehavior": "...",
      "loot": "... or null"
    }
  ],
  "terrain": ["terrain feature 1", "terrain feature 2", "terrain feature 3"],
  "twist": "One surprise or twist that emerges mid-fight",
  "nonCombatPath": "One potential non-combat resolution path"
}`;

const ENCOUNTER_TONES = [
  { value: 'tense',        label: 'Tense' },
  { value: 'mysterious',   label: 'Mysterious' },
  { value: 'grim',         label: 'Grim' },
  { value: 'darkly_funny', label: 'Darkly Funny' },
];

const ENCOUNTER_TYPES = [
  { value: 'combat',      label: 'Combat / Dangerous' },
  { value: 'social',      label: 'Friendly / Neutral Social' },
  { value: 'environmental', label: 'Environmental' },
  { value: 'wildcard',    label: 'Wild Card' },
];

const INTENSITIES = ['Low', 'Medium', 'High'];
const THREAT_SCALES = ['Skirmish', 'Confrontation', 'Setpiece'];
const NPC_DETAIL_LEVELS = ['Sketch', 'Scene NPC', 'Named Character'];

function EncounterGeneratorModule({ state, dispatch }) {
  const { useState: useS, useRef: useR } = React;
  const [apiKey, setApiKey] = useS(() => localStorage.getItem('gm_dashboard_apikey') || '');
  const [type, setType] = useS('wildcard');
  const [tone, setTone] = useS('tense');
  const [location, setLocation] = useS('');
  const [factionFocus, setFactionFocus] = useS('');
  const [pcSpotlight, setPcSpotlight] = useS('');
  const [intensity, setIntensity] = useS('Medium');
  const [threatScale, setThreatScale] = useS('Skirmish');
  const [npcDetailLevel, setNpcDetailLevel] = useS('Scene NPC');
  const [encounter, setEncounter] = useS(null);
  const [enemies, setEnemies] = useS(null);
  const [npc, setNpc] = useS(null);
  const [loading, setLoading] = useS(false);
  const [npcLoading, setNpcLoading] = useS(false);
  const [combatLoading, setCombatLoading] = useS(false);
  const [loadingMsg, setLoadingMsg] = useS('');
  const [error, setError] = useS('');
  const [cooldown, setCooldown] = useS(false);
  const loadTimer = useR(null);

  const campaign = getActiveCampaign(state);
  const pcs = campaign.characters || [];
  const factions = state.factions || [];

  const startCooldown = () => { setCooldown(true); setTimeout(() => setCooldown(false), 2000); };
  const rotateMsg = () => {
    let i = 0;
    clearInterval(loadTimer.current);
    loadTimer.current = setInterval(() => { setLoadingMsg(AI_LOADING_MSGS[i++ % AI_LOADING_MSGS.length]); }, 1800);
  };

  const generate = async () => {
    if (!apiKey.trim() || loading || cooldown) return;
    setLoading(true); setError(''); setEncounter(null); setEnemies(null); setNpc(null);
    rotateMsg();
    startCooldown();
    const ctx = buildCampaignContext(state);
    const prefs = [
      `Encounter type: ${type}`, `Tone: ${tone}`, `Intensity: ${intensity}`,
      location && `Location: ${location}`,
      factionFocus && `Faction focus: ${factionFocus}`,
      pcSpotlight && `PC spotlight: ${pcSpotlight}`,
    ].filter(Boolean).join('\n');
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nGM preferences:\n${prefs}`;
    try {
      const result = await callAI(apiKey, ENCOUNTER_SYSTEM_PROMPT, userMsg, 1500);
      setEncounter(result);
      if (result.type === 'combat') {
        await generateCombat(ctx, result);
      } else if (result.type === 'social') {
        await generateNPC(ctx, result);
      }
    } catch(e) {
      setError(e.message || 'AI call failed.');
    } finally {
      setLoading(false);
      clearInterval(loadTimer.current);
    }
  };

  const generateCombat = async (ctx, enc) => {
    setCombatLoading(true);
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nEncounter: ${enc?.title || ''}\nThreat scale: ${threatScale}`;
    try {
      const result = await callAI(apiKey, COMBAT_SYSTEM_PROMPT, userMsg, 1200);
      setEnemies(result);
    } catch(e) {
      // non-fatal — encounter card still shows
    } finally {
      setCombatLoading(false);
    }
  };

  const generateNPC = async (ctx, enc) => {
    setNpcLoading(true);
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nEncounter context: ${enc?.openingNarration || ''}\nDetail level: ${npcDetailLevel}`;
    try {
      const result = await callAI(apiKey, NPC_SYSTEM_PROMPT, userMsg, 800);
      setNpc(result);
    } catch(e) {
      // non-fatal
    } finally {
      setNpcLoading(false);
    }
  };

  const generateQuickNPC = async () => {
    if (!apiKey.trim() || npcLoading) return;
    setNpcLoading(true); setError('');
    const ctx = buildCampaignContext(state);
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nDetail level: ${npcDetailLevel}\nGenerate a standalone NPC appropriate for the current location.`;
    try {
      const result = await callAI(apiKey, NPC_SYSTEM_PROMPT, userMsg, 800);
      setNpc(result);
    } catch(e) {
      setError(e.message || 'AI call failed.');
    } finally {
      setNpcLoading(false);
    }
  };

  const saveNPC = () => {
    if (!npc) return;
    dispatch({ type: 'ADD_NPC_WITH_DATA', data: { name: npc.name || '', role: npc.role || '', faction: npc.faction || '', hook: npc.drive || '', secret: npc.secret || '' } });
    setNpc(n => ({ ...n, _saved: true }));
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
      <ApiKeyPanel apiKey={apiKey} onSave={setApiKey} />

      {/* Controls */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
        <Field label="Encounter Type">
          <select value={type} onChange={e => setType(e.target.value)} style={{ width:'100%' }}>
            {ENCOUNTER_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Tone">
          <select value={tone} onChange={e => setTone(e.target.value)} style={{ width:'100%' }}>
            {ENCOUNTER_TONES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Intensity">
          <select value={intensity} onChange={e => setIntensity(e.target.value)} style={{ width:'100%' }}>
            {INTENSITIES.map(i => <option key={i}>{i}</option>)}
          </select>
        </Field>
        <Field label="PC Spotlight">
          <select value={pcSpotlight} onChange={e => setPcSpotlight(e.target.value)} style={{ width:'100%' }}>
            <option value="">— Any —</option>
            {pcs.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Faction Focus">
          <select value={factionFocus} onChange={e => setFactionFocus(e.target.value)} style={{ width:'100%' }}>
            <option value="">— Any —</option>
            {factions.map(f => <option key={f.id} value={f.name}>{f.name}</option>)}
          </select>
        </Field>
        <Field label="Location Override">
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. drainage tunnel…" style={{ width:'100%' }} />
        </Field>
      </div>

      {type === 'combat' && (
        <Field label="Threat Scale">
          <div style={{ display:'flex', gap:6 }}>
            {THREAT_SCALES.map(s => (
              <button key={s} onClick={() => setThreatScale(s)}
                style={{ padding:'4px 12px', borderRadius:4, fontSize:12, fontWeight:600, cursor:'pointer',
                  background: threatScale===s ? '#92400e' : '#1f2937',
                  border: `1px solid ${threatScale===s ? '#b45309' : '#374151'}`,
                  color: threatScale===s ? '#fef3c7' : '#6b7280' }}>
                {s}
              </button>
            ))}
          </div>
        </Field>
      )}

      <div style={{ display:'flex', gap:8, alignItems:'center' }}>
        <Btn onClick={generate} variant="primary" style={{ opacity: (loading || cooldown) ? 0.5 : 1 }}>
          {loading ? (loadingMsg || 'Generating…') : 'Generate Encounter'}
        </Btn>
        <Field label="NPC Detail" style={{ margin:0 }}>
          <select value={npcDetailLevel} onChange={e => setNpcDetailLevel(e.target.value)}>
            {NPC_DETAIL_LEVELS.map(l => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Btn onClick={generateQuickNPC} style={{ opacity: npcLoading ? 0.5 : 1 }}>
          {npcLoading ? '…' : 'Quick NPC'}
        </Btn>
      </div>

      {error && <div style={{ color:'#ef4444', fontSize:12 }}>{error}</div>}

      {encounter && <EncounterCard encounter={encounter} />}
      {combatLoading && <div style={{ color:'#f59e0b', fontSize:12 }}>Generating enemies…</div>}
      {enemies && <CombatBlock data={enemies} />}
      {npcLoading && <div style={{ color:'#f59e0b', fontSize:12 }}>Generating NPC…</div>}
      {npc && <NPCCard npc={npc} saved={npc._saved} onSave={saveNPC} />}
    </div>
  );
}

function EncounterCard({ encounter: e }) {
  return (
    <div style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:8, padding:16 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:12 }}>
        <div style={{ fontSize:18, fontWeight:800, color:'#f1f5f9' }}>{e.title}</div>
        <div style={{ display:'flex', gap:6 }}>
          <span style={{ fontSize:10, fontWeight:700, letterSpacing:'0.05em', textTransform:'uppercase', padding:'2px 8px', borderRadius:3, background:'#1f2937', color:'#9ca3af' }}>{e.type}</span>
          <span style={{ fontSize:10, fontWeight:700, letterSpacing:'0.05em', textTransform:'uppercase', padding:'2px 8px', borderRadius:3, background:'#1f2937', color:'#9ca3af' }}>{e.tone}</span>
        </div>
      </div>

      <div style={{ fontSize:14, lineHeight:1.7, color:'#d1d5db', marginBottom:12, fontStyle:'italic', borderLeft:'3px solid #374151', paddingLeft:12 }}>
        {e.openingNarration}
      </div>
      <div style={{ fontSize:14, fontWeight:700, color:'#f59e0b', marginBottom:16 }}>{e.whatDoYouDo}</div>

      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8, marginBottom:12 }}>
        <OutcomeBox label="10+ Success" text={e.resolution?.success} color="#10b981" />
        <OutcomeBox label="7-9 Partial" text={e.resolution?.partial} color="#f59e0b" />
        <OutcomeBox label="6- Failure" text={e.resolution?.failure} color="#ef4444" />
      </div>

      {e.spotlight && <InfoRow label="PC Spotlight" value={e.spotlight} />}
      <InfoRow label="Escalation" value={e.escalation} />
      {e.loot && <InfoRow label="Loot" value={e.loot} />}

      <div style={{ marginTop:12, padding:10, background:'#0a1628', border:'1px solid #1e2d40', borderRadius:6, fontSize:12, color:'#4b5563', fontStyle:'italic' }}>
        <strong style={{ color:'#374151' }}>GM Notes: </strong>{e.gmNotes}
      </div>

      {(e.gmMoves||[]).length > 0 && (
        <div style={{ marginTop:10, display:'flex', gap:6, flexWrap:'wrap' }}>
          {e.gmMoves.map((m,i) => (
            <span key={i} style={{ fontSize:11, padding:'2px 8px', background:'#1a2035', border:'1px solid #2d3f5e', borderRadius:3, color:'#60a5fa' }}>{m}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function OutcomeBox({ label, text, color }) {
  return (
    <div style={{ background:'#0a1628', border:`1px solid ${color}33`, borderRadius:6, padding:10 }}>
      <div style={{ fontSize:10, fontWeight:700, color, letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:4 }}>{label}</div>
      <div style={{ fontSize:12, color:'#9ca3af', lineHeight:1.5 }}>{text}</div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div style={{ fontSize:13, marginBottom:6 }}>
      <strong style={{ color:'#6b7280' }}>{label}: </strong>
      <span style={{ color:'#9ca3af' }}>{value}</span>
    </div>
  );
}

function CombatBlock({ data }) {
  const { useState: useS } = React;
  const [open, setOpen] = useS(false);
  return (
    <div style={{ background:'#0f0a14', border:'1px solid #2d1f3d', borderRadius:8, overflow:'hidden' }}>
      <div onClick={() => setOpen(o => !o)} style={{ padding:'10px 16px', cursor:'pointer', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <span style={{ fontWeight:700, color:'#c084fc', fontSize:13 }}>Combat Details {data.enemies?.length ? `(${data.enemies.length} enemies)` : ''}</span>
        <span style={{ color:'#4b5563' }}>{open ? '▲' : '▼'}</span>
      </div>
      {open && (
        <div style={{ padding:'0 16px 16px' }}>
          {(data.enemies||[]).map((e,i) => (
            <div key={i} style={{ marginBottom:16, paddingBottom:16, borderBottom:'1px solid #1f1030' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                <span style={{ fontWeight:800, color:'#f1f5f9', fontSize:14 }}>{e.name}</span>
                <div style={{ display:'flex', gap:8, fontSize:12 }}>
                  <span style={{ color:'#ef4444' }}>HP {e.hp}</span>
                  <span style={{ color:'#f59e0b' }}>DMG {e.damage}</span>
                  <span style={{ color:'#9ca3af' }}>{e.range}</span>
                </div>
              </div>
              <div style={{ fontSize:12, color:'#6b7280', marginBottom:4 }}>{e.description}</div>
              <div style={{ fontSize:12, color:'#9ca3af', marginBottom:4 }}><strong style={{ color:'#6b7280' }}>Drive: </strong>{e.drive}</div>
              <div style={{ fontSize:12, color:'#9ca3af' }}><strong style={{ color:'#6b7280' }}>Behavior: </strong>{e.fightsBehavior}</div>
              {e.loot && <div style={{ fontSize:11, color:'#4b5563', marginTop:4 }}>Loot: {e.loot}</div>}
            </div>
          ))}
          {data.terrain && (
            <div style={{ marginBottom:10 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:6 }}>Terrain</div>
              {data.terrain.map((t,i) => <div key={i} style={{ fontSize:12, color:'#9ca3af', marginBottom:3 }}>· {t}</div>)}
            </div>
          )}
          {data.twist && <InfoRow label="Twist" value={data.twist} />}
          {data.nonCombatPath && <InfoRow label="Non-Combat Path" value={data.nonCombatPath} />}
        </div>
      )}
    </div>
  );
}

function NPCCard({ npc, saved, onSave }) {
  return (
    <div style={{ background:'#07140f', border:'1px solid #166534', borderRadius:8, padding:14 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:8 }}>
        <div>
          <span style={{ fontWeight:800, color:'#4ade80', fontSize:14 }}>{npc.name}</span>
          {npc.pronouns && <span style={{ fontSize:11, color:'#374151', marginLeft:8 }}>{npc.pronouns}</span>}
        </div>
        <Btn onClick={onSave} variant={saved ? 'default' : 'primary'} style={{ fontSize:11, padding:'3px 10px' }}>
          {saved ? '✓ Saved' : 'Save to NPCs'}
        </Btn>
      </div>
      <div style={{ fontSize:13, color:'#9ca3af', marginBottom:4 }}><strong style={{ color:'#6b7280' }}>Role: </strong>{npc.role}</div>
      {npc.appearance && <div style={{ fontSize:13, color:'#9ca3af', marginBottom:4 }}><strong style={{ color:'#6b7280' }}>Appearance: </strong>{npc.appearance}</div>}
      {npc.drive && <div style={{ fontSize:13, color:'#9ca3af', marginBottom:4 }}><strong style={{ color:'#6b7280' }}>Drive: </strong>{npc.drive}</div>}
      {npc.quirk && <div style={{ fontSize:13, color:'#9ca3af', marginBottom:4 }}><strong style={{ color:'#6b7280' }}>Quirk: </strong>{npc.quirk}</div>}
      {npc.rumor && <div style={{ fontSize:13, color:'#4b5563', marginBottom:4, fontStyle:'italic' }}><strong style={{ color:'#374151' }}>Rumor: </strong>{npc.rumor}</div>}
      {npc.pcHook && <div style={{ fontSize:12, color:'#f59e0b' }}>PC Hook: {npc.pcHook}</div>}
    </div>
  );
}
