import { useState, useEffect } from 'react';
import {
  DEFAULT_THEME_CONFIG,
  FONT_OPTIONS,
  THEME_STYLE_OPTIONS,
} from '../../lib/themes.js';
import {
  saveThemeRecord,
  deleteThemeRecord,
  updateAppSettings,
} from '../../lib/api.js';
import { CheckIcon, CopyIcon, EditIcon, EyeIcon, TrashIcon } from '../Icons.jsx';

export default function ThemeManagement({
  themes = [],
  activeThemeId,
  onPreviewTheme,
  onReload,
}) {
  const [selectedId, setSelectedId] = useState(activeThemeId || themes[0]?.id || '');
  const [editor, setEditor] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const selectedTheme = themes.find((t) => t.id === selectedId) || themes[0] || null;

  useEffect(() => {
    if (selectedTheme) {
      setEditor({
        id: selectedTheme.id,
        name: selectedTheme.name,
        style_type: selectedTheme.style_type,
        is_preset: selectedTheme.is_preset,
        config: {
          ...DEFAULT_THEME_CONFIG,
          ...(selectedTheme.config || {}),
          colors: { ...DEFAULT_THEME_CONFIG.colors, ...(selectedTheme.config?.colors || {}) },
          glass: { ...DEFAULT_THEME_CONFIG.glass, ...(selectedTheme.config?.glass || {}) },
          neu: { ...DEFAULT_THEME_CONFIG.neu, ...(selectedTheme.config?.neu || {}) },
          skeu: { ...DEFAULT_THEME_CONFIG.skeu, ...(selectedTheme.config?.skeu || {}) },
        },
      });
    }
  }, [selectedId, themes]);

  useEffect(() => {
    return () => {
      onPreviewTheme?.(null);
    };
  }, []);

  const updateCfg = (key, val) => {
    setMsg('');
    setEditor((p) => ({ ...p, config: { ...p.config, [key]: val } }));
  };

  const updateSub = (group, key, val) => {
    setMsg('');
    setEditor((p) => ({
      ...p,
      config: { ...p.config, [group]: { ...(p.config[group] || {}), [key]: val } },
    }));
  };

  const handlePreview = () => {
    if (!editor) return;
    if (previewing) {
      setPreviewing(false);
      onPreviewTheme?.(null);
    } else {
      setPreviewing(true);
      onPreviewTheme?.(editor);
    }
  };

  const handleApplyTheme = async (themeObj = editor) => {
    if (!themeObj) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      let targetId = themeObj.id;
      if (!targetId) {
        const created = await saveThemeRecord({ ...themeObj, is_preset: false });
        targetId = created.id;
      } else if (!themeObj.is_preset) {
        await saveThemeRecord(themeObj);
      }
      const nextColors = themeObj.config?.colors || DEFAULT_THEME_CONFIG.colors;
      const loginStyleMode = themeObj.style_type === 'dark_mode' ? 'dark' : 'light';
      await updateAppSettings(
        {
          active_theme_id: targetId,
          colors: nextColors,
          login_config: { styleMode: loginStyleMode },
        },
        'Theme Applied',
        'Theme Management'
      );
      setPreviewing(false);
      onPreviewTheme?.(null);
      setMsg(`Applied theme "${themeObj.name}". It is saved in MongoDB and applies across the entire website.`);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to apply theme.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCustomTheme = async () => {
    if (!editor) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      if (editor.is_preset) {
        const customName = prompt('Enter a name for your new custom theme:', `${editor.name} Custom`);
        if (!customName || !customName.trim()) { setBusy(false); return; }
        const created = await saveThemeRecord({
          name: customName.trim(),
          style_type: editor.style_type,
          is_preset: false,
          config: editor.config,
        });
        setSelectedId(created.id);
        setMsg(`Saved custom theme "${created.name}".`);
      } else {
        const updated = await saveThemeRecord(editor);
        setMsg(`Updated custom theme "${updated.name}".`);
      }
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to save theme.');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async () => {
    if (!editor) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const created = await saveThemeRecord({
        name: `${editor.name} Copy`,
        style_type: editor.style_type,
        is_preset: false,
        config: editor.config,
      });
      setSelectedId(created.id);
      setMsg(`Duplicated theme as "${created.name}".`);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to duplicate theme.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustom = async () => {
    if (!editor || editor.is_preset) return;
    if (!confirm(`Delete custom theme "${editor.name}"?`)) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const fallback = themes.find((t) => t.is_preset) || themes[0];
      if (activeThemeId === editor.id && fallback) {
        await updateAppSettings(
          { active_theme_id: fallback.id, colors: fallback.config?.colors || DEFAULT_THEME_CONFIG.colors },
          'Theme Reset Before Delete',
          'Theme Management'
        );
      }
      await deleteThemeRecord(editor);
      setSelectedId(fallback?.id || '');
      setMsg(`Deleted custom theme "${editor.name}".`);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Could not delete theme.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetTheme = async () => {
    const corp = themes.find((t) => t.style_type === 'corporate' && t.is_preset) || themes[0];
    if (!corp) return;
    setSelectedId(corp.id);
    await handleApplyTheme(corp);
  };

  return (
    <div className="theme-layout">
      <div className="panel">
        <div className="bar">
          <h3 style={{ margin: 0 }}>Preset &amp; Custom Themes ({themes.length})</h3>
          <button type="button" className="btn-sm" onClick={handleResetTheme} disabled={busy}>
            Reset Theme
          </button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          10 ready-made design styles plus custom saved themes.
        </p>

        <div className="theme-cards-list">
          {themes.map((t) => {
            const c = t.config?.colors || DEFAULT_THEME_CONFIG.colors;
            const isActive = t.id === activeThemeId;
            const isSelected = t.id === selectedId;
            return (
              <div
                key={t.id}
                className={`theme-item ${isSelected ? 'selected' : ''}`}
                onClick={() => { setSelectedId(t.id); setPreviewing(false); onPreviewTheme?.(null); }}
              >
                <div className="theme-swatches">
                  <span style={{ background: c.primary }} />
                  <span style={{ background: c.sidebar }} />
                  <span style={{ background: c.background }} />
                  <span style={{ background: c.accent }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{t.name}</strong>
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    {t.style_type.replace('_', ' ')} • {t.is_preset ? 'Preset' : 'Custom'}
                  </div>
                </div>
                {isActive && <span className="tag present">Active</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel">
        {editor ? (
          <>
            <div className="bar">
              <div>
                <h3 style={{ margin: 0 }}>Customize: {editor.name}</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Edit theme properties, preview live, or save as a custom theme.
                </p>
              </div>
              <div className="action-group">
                <button type="button" className="btn-sm btn-icon" onClick={handlePreview}>
                  <EyeIcon size={14} /> {previewing ? 'Stop Preview' : 'Preview Theme'}
                </button>
                <button type="button" className="btn-sm btn-icon" onClick={handleDuplicate} disabled={busy}>
                  <CopyIcon size={14} /> Duplicate
                </button>
                {!editor.is_preset && (
                  <button type="button" className="btn-sm btn-icon danger" onClick={handleDeleteCustom} disabled={busy}>
                    <TrashIcon size={14} /> Delete
                  </button>
                )}
              </div>
            </div>

            {err && <div className="alert">{err}</div>}
            {msg && <div className="ok-banner">{msg}</div>}

            <div className="form" style={{ marginTop: 12 }}>
              <label>
                Theme Name
                <input
                  value={editor.name}
                  disabled={editor.is_preset}
                  onChange={(e) => setEditor((p) => ({ ...p, name: e.target.value }))}
                />
              </label>
              <label>
                Design Style
                <select
                  value={editor.style_type}
                  onChange={(e) => setEditor((p) => ({ ...p, style_type: e.target.value }))}
                >
                  {THEME_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <label>
                Font Family
                <select value={editor.config.fontFamily} onChange={(e) => updateCfg('fontFamily', e.target.value)}>
                  {FONT_OPTIONS.map((f) => <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>)}
                </select>
              </label>
              <label>
                Font Size ({editor.config.fontSize}px)
                <input
                  type="range"
                  min="12"
                  max="18"
                  value={editor.config.fontSize}
                  onChange={(e) => updateCfg('fontSize', Number(e.target.value))}
                />
              </label>
              <label>
                Border Radius ({editor.config.borderRadius}px)
                <input
                  type="range"
                  min="0"
                  max="24"
                  value={editor.config.borderRadius}
                  onChange={(e) => updateCfg('borderRadius', Number(e.target.value))}
                />
              </label>
              <label>
                Button Shape
                <select value={editor.config.buttonShape} onChange={(e) => updateCfg('buttonShape', e.target.value)}>
                  <option value="rounded">Rounded</option>
                  <option value="pill">Pill</option>
                  <option value="square">Square</option>
                </select>
              </label>
              <label>
                Sidebar Style
                <select value={editor.config.sidebarStyle} onChange={(e) => updateCfg('sidebarStyle', e.target.value)}>
                  <option value="solid">Solid</option>
                  <option value="glass">Glass</option>
                  <option value="gradient">Gradient</option>
                  <option value="bordered">Bordered</option>
                </select>
              </label>
              <label>
                Header Style
                <select value={editor.config.headerStyle} onChange={(e) => updateCfg('headerStyle', e.target.value)}>
                  <option value="solid">Solid</option>
                  <option value="glass">Glass</option>
                  <option value="elevated">Elevated</option>
                  <option value="minimal">Minimal</option>
                </select>
              </label>
              <label>
                Table Design
                <select value={editor.config.tableDesign} onChange={(e) => updateCfg('tableDesign', e.target.value)}>
                  <option value="clean">Clean</option>
                  <option value="striped">Striped</option>
                  <option value="bordered">Bordered</option>
                  <option value="compact">Compact</option>
                </select>
              </label>
              <label>
                Card Shadow
                <input value={editor.config.cardShadow} onChange={(e) => updateCfg('cardShadow', e.target.value)} />
              </label>
            </div>

            {/* Theme Colors Section */}
            <div className="morphism-box">
              <h4 style={{ margin: '0 0 10px' }}>Theme Color Palette</h4>
              <div className="form">
                {[
                  ['primary', 'Primary Colour'],
                  ['secondary', 'Secondary Colour'],
                  ['background', 'Background'],
                  ['sidebar', 'Sidebar'],
                  ['header', 'Header'],
                  ['button', 'Button'],
                  ['text', 'Text Colour'],
                  ['accent', 'Accent Colour'],
                  ['cardBackground', 'Card Background'],
                  ['border', 'Border Colour'],
                ].map(([key, label]) => {
                  const val = editor.config.colors?.[key] || '#1d4ed8';
                  const hexVal = /^#[0-9a-fA-F]{6}$/.test(val) ? val : '#1d4ed8';
                  return (
                    <label key={key}>
                      {label}
                      <div className="pw">
                        <input
                          type="color"
                          value={hexVal}
                          onChange={(e) => updateSub('colors', key, e.target.value)}
                        />
                        <input
                          value={val}
                          onChange={(e) => updateSub('colors', key, e.target.value)}
                          placeholder="#hex or gradient"
                        />
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Morphism Customization Section */}
            <div className="morphism-box">
              <h4 style={{ margin: '0 0 10px' }}>Glassmorphism Customization</h4>
              <div className="form">
                <label>
                  Glass Transparency ({editor.config.glass.transparency})
                  <input
                    type="range"
                    min="0.2"
                    max="1"
                    step="0.02"
                    value={editor.config.glass.transparency}
                    onChange={(e) => updateSub('glass', 'transparency', Number(e.target.value))}
                  />
                </label>
                <label>
                  Blur Intensity ({editor.config.glass.blur}px)
                  <input
                    type="range"
                    min="0"
                    max="30"
                    value={editor.config.glass.blur}
                    onChange={(e) => updateSub('glass', 'blur', Number(e.target.value))}
                  />
                </label>
                <label>
                  Border Transparency ({editor.config.glass.borderTransparency})
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={editor.config.glass.borderTransparency}
                    onChange={(e) => updateSub('glass', 'borderTransparency', Number(e.target.value))}
                  />
                </label>
                <label>
                  Shadow Intensity ({editor.config.glass.shadowIntensity})
                  <input
                    type="range"
                    min="0"
                    max="0.5"
                    step="0.02"
                    value={editor.config.glass.shadowIntensity}
                    onChange={(e) => updateSub('glass', 'shadowIntensity', Number(e.target.value))}
                  />
                </label>
                <label>
                  Glass Card Background
                  <input
                    value={editor.config.glass.cardBg}
                    onChange={(e) => updateSub('glass', 'cardBg', e.target.value)}
                  />
                </label>
              </div>
            </div>

            <div className="morphism-box">
              <h4 style={{ margin: '0 0 10px' }}>Neumorphism Customization</h4>
              <div className="form">
                <label>
                  Light Shadow
                  <div className="pw">
                    <input type="color" value={editor.config.neu.lightShadow} onChange={(e) => updateSub('neu', 'lightShadow', e.target.value)} />
                    <input value={editor.config.neu.lightShadow} onChange={(e) => updateSub('neu', 'lightShadow', e.target.value)} />
                  </div>
                </label>
                <label>
                  Dark Shadow
                  <div className="pw">
                    <input type="color" value={editor.config.neu.darkShadow} onChange={(e) => updateSub('neu', 'darkShadow', e.target.value)} />
                    <input value={editor.config.neu.darkShadow} onChange={(e) => updateSub('neu', 'darkShadow', e.target.value)} />
                  </div>
                </label>
                <label>
                  Shadow Distance ({editor.config.neu.distance}px)
                  <input
                    type="range"
                    min="2"
                    max="18"
                    value={editor.config.neu.distance}
                    onChange={(e) => updateSub('neu', 'distance', Number(e.target.value))}
                  />
                </label>
                <label>
                  Shadow Blur ({editor.config.neu.blur}px)
                  <input
                    type="range"
                    min="4"
                    max="36"
                    value={editor.config.neu.blur}
                    onChange={(e) => updateSub('neu', 'blur', Number(e.target.value))}
                  />
                </label>
                <label>
                  Raised / Inset Style
                  <select value={editor.config.neu.mode} onChange={(e) => updateSub('neu', 'mode', e.target.value)}>
                    <option value="raised">Raised (Outset)</option>
                    <option value="inset">Inset (Pressed)</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="morphism-box">
              <h4 style={{ margin: '0 0 10px' }}>Skeuomorphism Customization</h4>
              <div className="form">
                <label>
                  Surface Texture
                  <select value={editor.config.skeu.texture} onChange={(e) => updateSub('skeu', 'texture', e.target.value)}>
                    <option value="none">None</option>
                    <option value="subtle-linen">Subtle Linen</option>
                    <option value="brushed-metal">Brushed Metal</option>
                  </select>
                </label>
                <label>
                  Gradient Depth ({editor.config.skeu.gradientDepth}%)
                  <input
                    type="range"
                    min="0"
                    max="40"
                    value={editor.config.skeu.gradientDepth}
                    onChange={(e) => updateSub('skeu', 'gradientDepth', Number(e.target.value))}
                  />
                </label>
                <label>
                  Border Style
                  <select value={editor.config.skeu.borderStyle} onChange={(e) => updateSub('skeu', 'borderStyle', e.target.value)}>
                    <option value="flat">Flat</option>
                    <option value="solid">Solid</option>
                    <option value="soft">Soft</option>
                    <option value="bevel">Bevel</option>
                  </select>
                </label>
                <label>
                  Highlight Intensity ({editor.config.skeu.highlightIntensity})
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={editor.config.skeu.highlightIntensity}
                    onChange={(e) => updateSub('skeu', 'highlightIntensity', Number(e.target.value))}
                  />
                </label>
              </div>
            </div>

            <div className="row-end">
              <button type="button" className="btn-icon" onClick={handleSaveCustomTheme} disabled={busy}>
                <EditIcon size={15} /> {editor.is_preset ? 'Save as Custom Theme' : 'Save Theme Changes'}
              </button>
              <button type="button" className="primary btn-icon" onClick={() => handleApplyTheme(editor)} disabled={busy}>
                <CheckIcon /> {busy ? 'Applying...' : 'Apply Theme'}
              </button>
            </div>
          </>
        ) : (
          <p className="empty">Select a theme to customize.</p>
        )}
      </div>
    </div>
  );
}
