import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { SessionAuthoringWorkspace } from '../../src/components/ide/SessionAuthoringWorkspace';
import { GameModulesIdeView } from '../../src/components/views/GameModulesIdeView';
import {
  MemoryPersistenceBackend,
  OfflineSqliteDatabase,
  LocalLibraryConflictError,
} from '../../src/persistence/sqliteDatabase';
import { StudyRepository } from '../../src/persistence/repository';
import { createSessionStarter } from '../../src/engine/runtime/sessionAuthoring';
import { parseSessionRunnableApp } from '../../src/engine/runtime/sessionRunnableImport';

export async function verifySessionAuthoringFixture(stage: HTMLElement) {
  const db = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(db);
  const host = document.createElement('div');
  stage.append(host);
  const root = createRoot(host);

  async function wait<T>(get: () => T | undefined | null | false, label: string): Promise<T> {
    const end = Date.now() + 12000;
    while (Date.now() < end) {
      const result = get();
      if (result) return result;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error(label);
  }

  const button = (label: string, scope: ParentNode = host) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => !b.disabled && b.textContent?.trim().startsWith(label)
    );
  const click = async (label: string, scope: ParentNode = host) =>
    (await wait(() => button(label, scope), `${label} missing`)).click();

  const fillInput = (input: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  try {
    root.render(createElement(SessionAuthoringWorkspace, { repo }));
    await click('New Game Module');
    await wait(() => host.textContent?.includes('renderSession(ctx)'), 'Session framework contract missing');
    if (host.querySelector('button[aria-pressed="true"]')?.textContent?.includes('renderGame')) {
      throw Error('Legacy framework contract displayed');
    }

    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await wait(
      () => [...host.querySelectorAll('button[aria-pressed="true"]')].length === 2,
      'Multi-type selection missing'
    );

    await click('AI Prompt Guide');
    const requiredGuideParts = ['renderSession(ctx)', 'Flashcard (flashcard)', 'Multiple Choice (multiple_choice)', 'Continuous Completion', 'Continuous Mastery'];
    await wait(() => {
      const prompt=document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview');
      return prompt && requiredGuideParts.every(part=>prompt.value.includes(part));
    }, 'Wrong session AI contract (selected types and continuous defaults must appear)');
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();

    await click('Next: Code & Live Test');
    if (host.querySelector('iframe')) {
      throw Error('New empty draft auto-generated starter preview');
    }
    await click('Generate Starter');
    // Legacy navigation/viewport checks intentionally use the explicit legacy policy.
    // First verify unmarked drafts really default to Completion.
    const progression=()=>host.querySelector<HTMLSelectElement>('select[id^="ide-session-progression-"]');
    await wait(()=>progression()?.value==='completion'&&host.querySelector('iframe'),'Completion-first preview missing');
    const checking=host.querySelector<HTMLSelectElement>('select[id^="ide-session-checking-"]');
    if(!checking?.disabled||checking.value!=='after_answering')throw Error('Continuous checking must be locked');
    const chooseLegacy=async(keepDetails=false)=>{
      if(!host.querySelector('#ide-session-requirements'))await click('Details');
      const req=await wait(()=>host.querySelector<HTMLSelectElement>('#ide-session-requirements'),'Progression requirements missing');
      req.value='legacy_normal_only';req.dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>progression()?.value==='standard','Explicit legacy mode missing');
      const checkMode=await wait(()=>host.querySelector<HTMLSelectElement>('select[id^="ide-session-checking-"]'),'Legacy checking missing');
      checkMode.value='review_at_end';checkMode.dispatchEvent(new Event('change',{bubbles:true}));
      if(!keepDetails&&host.querySelector('#ide-session-requirements'))await click('Details');
    };
    await chooseLegacy();
    const frame = await wait(() => button('Next') && host.textContent?.includes('Item 1 of 2') && host.querySelector('iframe'), 'Preview not active');
    await click('Next');
    await wait(() => host.textContent?.includes('Item 2 of 2'), 'Navigation missing');
    if (host.querySelector('iframe') !== frame) throw Error('Preview remounted on navigation');

    const display = () =>
      host.querySelector('[data-session-preview-display]')?.getAttribute('data-session-preview-display') ??
      'window';
    const activePreset = async () =>
      await wait(
        () => host.querySelector<HTMLSelectElement>(`#game-device-${display()}`),
        'Viewport selector missing'
      );
    const choose = async (value: string) => {
      const preset = await activePreset();
      preset.value = value;
      preset.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const size = (width: number, height: number) => {
      const rect = frame.getBoundingClientRect();
      return Math.abs(rect.width - width) <= 2 && Math.abs(rect.height - height) <= 2;
    };
    const checkPersistent = () => {
      if (host.querySelector('iframe') !== frame || !host.textContent?.includes('Item 2 of 2')) {
        throw Error('Display change reset session');
      }
    };

    await choose('mobile');
    await wait(() => size(390, 844), 'Phone viewport incorrect');
    checkPersistent();

    await click('Rotate viewport');
    await wait(
      () => size(844, 390) && host.querySelector<HTMLSelectElement>(`#game-device-${display()}`)?.value === 'custom',
      'Rotated viewport incorrect'
    );
    checkPersistent();

    const customWidth = await wait(
      () => host.querySelector<HTMLInputElement>('input[aria-label="Preview width"]'),
      'Custom width missing'
    );
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(customWidth, '120');
    customWidth.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await wait(() => size(240, 390), 'Custom width clamp missing');
    checkPersistent();

    await choose('tablet');
    await wait(() => size(768, 1024), 'Tablet viewport incorrect');
    checkPersistent();

    const pressDisplay = async (label: string) =>
      (
        await wait(
          () => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`),
          `${label} missing`
        )
      ).click();

    await pressDisplay('Dock Live Test to Sidebar');
    await wait(() => display() === 'docked' && size(768, 1024), 'Docked preview missing');
    checkPersistent();

    await pressDisplay('Open Live Test in Second Window');
    await wait(() => display() === 'window' && size(768, 1024), 'Floating preview missing');
    checkPersistent();

    await pressDisplay('Minimize Live Test Window');
    await wait(() => frame.getClientRects().length === 0, 'Minimize did not hide preview');
    checkPersistent();

    await pressDisplay('Restore Live Test Window');
    await wait(() => size(768, 1024), 'Restore missing');
    checkPersistent();

    await pressDisplay('Full Screen Live Test');
    await wait(() => display() === 'fullscreen' && size(768, 1024), 'Expanded preview missing');
    checkPersistent();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await wait(() => display() === 'window' && size(768, 1024), 'Escape did not restore window');
    await pressDisplay('Dock Live Test to Sidebar');
    await wait(() => display() === 'docked' && size(768, 1024), 'Dock after Escape failed');
    checkPersistent();

    await choose('full');
    await wait(
      () => Math.abs(frame.getBoundingClientRect().height - 360) <= 2,
      'Available viewport missing'
    );
    checkPersistent();

    await click('Finish Preview');
    await click('Confirm');
    await wait(() => host.textContent?.includes('Preview complete'), 'Preview completion missing');

    const select = await wait(
      () =>
        [...host.querySelectorAll<HTMLSelectElement>('select')].find((s) =>
          [...s.options].some((o) => o.value === 'after_answering')
        ),
      'Check mode missing'
    );
    select.value = 'after_answering';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(() => button('Next') && host.textContent?.includes('Item 1 of 2'), 'Immediate mode preview missing');

    const viewport = await wait(
      () => host.querySelector('[aria-label="Session game viewport"]'),
      'Preview viewport missing'
    );
    const outgoing = await wait(() => viewport.querySelector('iframe'), 'Restart fixture missing');
    let frameCount = viewport.querySelectorAll('iframe').length;
    let peak = frameCount;
    const observe = (records: MutationRecord[]) => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node instanceof HTMLIFrameElement) frameCount--;
        }
        for (const node of record.addedNodes) {
          if (node instanceof HTMLIFrameElement) frameCount++;
        }
        peak = Math.max(peak, frameCount);
      }
    };
    const observer = new MutationObserver(observe);
    observer.observe(viewport, { childList: true });
    try {
      await click('Run Stage');
      await wait(
        () => !outgoing.isConnected || outgoing.style.display === 'none',
        'Outgoing preview remained visible during disposal'
      );
      for (let i = 0; i < 5; i++) {
        await click('Run Stage');
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
      await wait(
        () =>
          button('Next') &&
          host.textContent?.includes('Item 1 of 2') &&
          viewport.querySelectorAll('iframe').length === 1 &&
          !outgoing.isConnected,
        'Rapid restart did not converge to one active preview'
      );
      const replacement = viewport.querySelector('iframe')!;
      await new Promise((resolve) => setTimeout(resolve, 400));
      observe(observer.takeRecords());
      if (peak > 1 || frameCount !== 1 || viewport.querySelector('iframe') !== replacement) {
        throw Error('Rapid restart overlapped or removed the replacement iframe');
      }
      await click('Next');
      await wait(() => host.textContent?.includes('Item 2 of 2'), 'Replacement preview not interactive');
      if (viewport.querySelector('iframe') !== replacement) throw Error('Replacement remounted on navigation');
      await click('Run Stage');
      await wait(
        () =>
          button('Next') &&
          host.textContent?.includes('Item 1 of 2') &&
          viewport.querySelector('iframe') !== replacement,
        'Final preview restart failed'
      );
    } finally {
      observer.disconnect();
    }

    if (Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0]) !== 0) {
      throw Error('Preview recorded official history');
    }

    await click('Save Module');
    await click('Details');
    await wait(
      () => repo.listSessionSourceProjects().length === 1 && button('Install into Study Session'),
      'Saved project missing'
    );
    const saved = repo.listSessionSourceProjects()[0];
    if (saved.supported_types.length !== 2 || saved.installed) throw Error('Incorrect saved draft');

    await click('Install into Study Session');
    await wait(
      () => repo.listSessionSourceProjects()[0]?.installed && button('Uninstall Module'),
      'Installation missing'
    );

    const nameInput = await wait(() => host.querySelector<HTMLInputElement>('#ide-mod-name'), 'Game name missing');
    fillInput(nameInput, 'Unsaved name');
    await wait(() => host.textContent?.includes('Unsaved changes'), 'Dirty metadata not detected');

    await click('New Game Module');
    await wait(() => host.querySelector('dialog[open]'), 'Dirty transition not guarded');
    await click('Cancel');
    await wait(() => !host.querySelector('dialog[open]'), 'Cancel failed');

    await click('New Game Module');
    await wait(() => host.querySelector('dialog[open]'), 'Discard confirmation missing');
    await click('Discard changes');

    await click('Installed Modules');
    const card = await wait(
      () => [...host.querySelectorAll('article')].find((a) => a.textContent?.includes(saved.name)),
      'Saved card missing'
    );
    await click('Edit in IDE', card);
    await wait(
      () => host.textContent?.includes('Flashcard, Multiple Choice') && button('Uninstall Module'),
      'Reopen lost installed metadata'
    );
    if (repo.listSessionSourceProjects()[0].name !== saved.name) {
      throw Error('Discard changed stored project');
    }

    await click('New Game Module');
    await click('React 19');
    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await click('AI Prompt Guide');
    const reactPrompt = await wait(
      () => document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),
      'React guide missing'
    );
    if (
      !reactPrompt.value.includes('SessionGame({ state, submit') ||
      !reactPrompt.value.includes('submit(answer, state.revision)')
    ) {
      throw Error('React guide contract missing');
    }
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');
    await click('Generate Starter');
    await chooseLegacy(true);
    await wait(() => button('Next') && host.textContent?.includes('Item 1 of 2'), 'React starter not active');
    const reactFrame = host.querySelector('iframe');
    await click('Next');
    await wait(() => host.textContent?.includes('Item 2 of 2'), 'React mixed item navigation missing');
    if (host.querySelector('iframe') !== reactFrame) throw Error('React preview remounted');
    await click('Save Module');
    await wait(
      () => repo.listSessionSourceProjects().some((m) => m.framework === 'react') && button('Install into Study Session'),
      'React save missing'
    );
    await click('Install into Study Session');
    await wait(
      () => repo.listSessionSourceProjects().some((m) => m.framework === 'react' && m.installed),
      'React install missing'
    );

    await click('New Game Module');
    await click('HTML5 Canvas 2D');
    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await click('AI Prompt Guide');
    const canvasPrompt = await wait(
      () => document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),
      'Canvas guide missing'
    );
    if (
      !canvasPrompt.value.includes('ctx.onFrame') ||
      !canvasPrompt.value.includes('ctx.getViewport') ||
      !canvasPrompt.value.includes('ctx.submit(answer, state.revision)')
    ) {
      throw Error('Canvas guide contract missing');
    }
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');
    await click('Generate Starter');
    await chooseLegacy(true);
    await wait(() => button('Next') && host.textContent?.includes('Item 1 of 2'), 'Canvas starter not active');
    const canvasFrame = host.querySelector('iframe');
    await click('Next');
    await wait(() => host.textContent?.includes('Item 2 of 2'), 'Canvas mixed item navigation missing');
    if (host.querySelector('iframe') !== canvasFrame) throw Error('Canvas preview remounted');
    await click('Save Module');
    await wait(
      () => repo.listSessionSourceProjects().some((m) => m.framework === 'canvas2d') && button('Install into Study Session'),
      'Canvas save missing'
    );
    await click('Install into Study Session');
    await wait(
      () => repo.listSessionSourceProjects().some((m) => m.framework === 'canvas2d' && m.installed),
      'Canvas install missing'
    );

    await click('New Game Module');
    await click('Web Components');
    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await click('AI Prompt Guide');
    const elementPrompt = await wait(
      () => document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),
      'Web Components guide missing'
    );
    if (
      !elementPrompt.value.includes('StudySessionElement extends HTMLElement') ||
      !elementPrompt.value.includes('this.ctx.submit(answer, state.revision)') ||
      !elementPrompt.value.includes('disconnectedCallback')
    ) {
      throw Error('Web Components guide contract missing');
    }
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');
    await click('Generate Starter');
    await chooseLegacy(true);
    await wait(
      () => button('Next') && host.textContent?.includes('Item 1 of 2'),
      'Web Components starter not active'
    );
    const elementFrame = host.querySelector('iframe');
    await click('Next');
    await wait(
      () => host.textContent?.includes('Item 2 of 2'),
      'Web Components mixed item navigation missing'
    );
    if (host.querySelector('iframe') !== elementFrame) throw Error('Web Components preview remounted');
    await click('Save Module');
    await wait(
      () =>
        repo.listSessionSourceProjects().some((m) => m.framework === 'web_components') &&
        button('Install into Study Session'),
      'Web Components save missing'
    );
    await click('Install into Study Session');
    await wait(
      () => repo.listSessionSourceProjects().some((m) => m.framework === 'web_components' && m.installed),
      'Web Components install missing'
    );
  } finally {
    root.unmount();
    host.remove();
    db.close();
  }
}

export async function verifySessionDistributionFixture(stage: HTMLElement) {
  const db = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(db);
  const host = document.createElement('div');
  stage.append(host);
  const root = createRoot(host);

  async function wait<T>(read: () => T | undefined | null | false, label: string): Promise<T> {
    const end = Date.now() + 12000;
    while (Date.now() < end) {
      const value = read();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error(`${label} ${host.textContent?.slice(0, 400)}`);
  }

  const button = (label: string, scope: ParentNode = host) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => !b.disabled && b.textContent?.trim() === label
    );
  const click = async (label: string, scope: ParentNode = host) =>
    (await wait(() => button(label, scope), `${label} missing`)).click();

  const originalURL = URL.createObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;
  let captured: Blob | null = null;
  URL.createObjectURL = function (blob: Blob | MediaSource) {
    if (blob instanceof Blob && blob.type.startsWith('text/html')) captured = blob;
    return originalURL.call(URL, blob);
  };
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download.endsWith('.studyverse-app.html')) originalClick.call(this);
  };

  try {
    const types = ['flashcard', 'multiple_choice'] as const;
    const starter = createSessionStarter(types, 'react');
    const saved = await repo.saveSessionSourceProject(
      {
        name: 'Distribution fixture',
        description: 'Fixture',
        framework: 'react',
        supported_types: [...types],
        installed: false,
        source_code: starter.files[0].content,
        files: starter.files,
        entry_file: starter.entryFile,
      },
      null
    );

    root.render(createElement(SessionAuthoringWorkspace, { repo }));
    const card = () => [...host.querySelectorAll('article')].find((a) => a.textContent?.includes(saved.name));
    await click('Download App', await wait(card, 'Source card missing'));
    const blob = await wait(() => captured, 'Download did not produce HTML');
    const raw = await blob.text();
    const parsed = parseSessionRunnableApp(raw);
    if (
      parsed.manifest.name !== saved.name ||
      parsed.manifest.framework !== 'react' ||
      parsed.manifest.supported_types.length !== 2
    ) {
      throw Error('Source export metadata mismatch');
    }
    await wait(() => button('Game Module IDE'), 'Export still busy');

    const input = await wait(
      () => host.querySelector<HTMLInputElement>('input[type=file][accept*=".html"]'),
      'Import picker missing'
    );
    function importRaw(value: string) {
      const dt = new DataTransfer();
      dt.items.add(new File([value], 'arbitrary-name.html', { type: 'text/html' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    importRaw('<html>invalid</html>');
    await wait(() => host.querySelector('[role=alert]'), 'Malformed import not reported');
    if (repo.listSessionRunnableProjects().length) throw Error('Malformed import mutated storage');

    const poisoned = raw.replace(
      'StudyVerseSessionStandalone.startStandaloneSession();',
      'throw Error("UNTRUSTED_OUTER_FIXTURE");'
    );
    if (poisoned === raw) throw Error('Outer fixture not poisoned');
    importRaw(poisoned);

    const imported = await wait(() => repo.listSessionRunnableProjects()[0], 'Compiled import missing');
    if (imported.installed || imported.id === saved.id || imported.name !== saved.name) {
      throw Error('Import overwrote source or installed without consent');
    }

    const compiledCard = () =>
      [...host.querySelectorAll('article')].find((a) => a.textContent?.includes('Compiled App (Runnable)'));
    const compiled = await wait(compiledCard, 'Compiled card missing');
    if (button('Edit in IDE', compiled) || compiled.textContent?.includes('arbitrary-name.html')) {
      throw Error('Compiled source editing or filename displayed');
    }

    await click('Install into Study Session', compiled);
    await wait(
      () => repo.getSavedSessionProject(imported.id)?.installed && button('Uninstall Module', compiled),
      'Compiled install missing'
    );

    captured = null;
    await click('Download App', compiled);
    const exported = await (await wait(() => captured, 'Compiled download missing')).text();
    if (
      exported.includes('UNTRUSTED_OUTER_FIXTURE') ||
      parseSessionRunnableApp(exported).guestDocument !== parsed.guestDocument
    ) {
      throw Error('Re-export retained untrusted outer host or changed guest');
    }
    await wait(() => button('Uninstall Module', compiled), 'Export still busy');
    await click('Uninstall Module', compiled);
    await wait(
      () =>
        repo.getSavedSessionProject(imported.id)?.installed === false &&
        button('Install into Study Session', compiled),
      'Compiled uninstall missing'
    );

    if (
      repo.listSessionSourceProjects()[0].id !== saved.id ||
      repo.listGameModules({ integrationType: 'study_session' }).length !== 2 ||
      repo.listGameModules().find((m) => m.id === imported.id)?.installed
    ) {
      throw Error('Source identity or public catalog changed');
    }

    const sourceCard = () =>
      [...host.querySelectorAll('article')].find(
        (a) => a.textContent?.includes(saved.name) && !a.textContent?.includes('Compiled App (Runnable)')
      );
    await click('Edit in IDE', await wait(sourceCard, 'Editable card missing'));
    const name = await wait(() => host.querySelector<HTMLInputElement>('#ide-mod-name'), 'Name missing');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Unsaved change');
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(() => host.textContent?.includes('Unsaved changes'), 'Dirty source not detected');

    await click('Installed Modules (0/2)');
    await click('Delete Code', await wait(sourceCard, 'Source missing'));
    const dirtyDialog = await wait(() => host.querySelector('dialog[open]'), 'Dirty delete guard missing');
    await click('Cancel', dirtyDialog);
    if (repo.getSavedSessionProject(saved.id)?.is_compiled_app) throw Error('Dirty project converted');

    await click('Game Module IDE');
    await click('Save Module');
    await wait(
      () => repo.getSavedSessionProject(saved.id)?.name === 'Unsaved change',
      'Saved edit missing'
    );

    await click('Installed Modules (0/2)');
    const renamedCard = () =>
      [...host.querySelectorAll('article')].find((a) => a.textContent?.includes('Unsaved change'));
    await click('Install into Study Session', await wait(renamedCard, 'Renamed card missing'));
    await wait(
      () => repo.getSavedSessionProject(saved.id)?.installed && button('Uninstall Module', renamedCard()!),
      'Source install missing'
    );

    await click('Delete Code', renamedCard()!);
    const dialog = await wait(() => host.querySelector('dialog[open]'), 'Conversion confirmation missing');
    await click('Cancel', dialog);
    await wait(() => !host.querySelector('dialog[open]'), 'Cancel failed');
    if (repo.getSavedSessionProject(saved.id)?.is_compiled_app) throw Error('Cancel deleted source');

    const stale = repo.getProjectAssetSaveToken(saved.id)!;
    await click('Delete Code', renamedCard()!);
    const confirm = await wait(() => host.querySelector('dialog[open]'), 'Conversion dialog missing');
    await click('Delete Code & Keep App', confirm);
    await wait(
      () =>
        repo.getSavedSessionProject(saved.id)?.is_compiled_app &&
        host.textContent?.includes('Editable code deleted.'),
      'Conversion missing'
    );

    const retained = repo.getSavedSessionProject(saved.id)!;
    if (
      !retained.installed ||
      retained.name !== 'Unsaved change' ||
      retained.source_code !== '' ||
      retained.files !== undefined ||
      retained.supported_types.length !== 2
    ) {
      throw Error('Retained identity or metadata mismatch');
    }
    if (button('Edit in IDE', renamedCard()!) || button('Delete Code', renamedCard()!)) {
      throw Error('Compiled card offers source actions');
    }
    let rejected = false;
    try {
      await repo.retainSessionRunnableAndDeleteSource(stale);
    } catch (e) {
      rejected = e instanceof LocalLibraryConflictError;
    }
    if (!rejected) throw Error('Stale source token was accepted');

    await click('Game Module IDE');
    await wait(() => !host.querySelector('iframe') && !host.querySelector('#ide-mod-name') && host.querySelector('nav[aria-label="Game creation steps"]'), 'Converted editor draft was not cleared');
  } finally {
    URL.createObjectURL = originalURL;
    HTMLAnchorElement.prototype.click = originalClick;
    root.unmount();
    host.remove();
    db.close();
  }
}

export async function verifySharedSessionIdeRoute(stage: HTMLElement) {
  const db = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(db);
  const host = document.createElement('div');
  stage.append(host);
  const root = createRoot(host);

  let guard: ((proceed: () => void) => void) | null = null;
  let configured = 0;
  let departed = 0;
  let refreshes = 0;
  const props = {
    integrationType: 'study_session' as const,
    modules: [],
    sets: [],
    repo,
    onModulesChanged: () => {
      refreshes++;
    },
    onOpenStudyConfigurator: () => {
      configured++;
    },
    registerNavigationGuard: (next: ((proceed: () => void) => void) | null) => {
      guard = next;
    },
  };

  async function wait<T>(read: () => T | undefined | null | false, label: string): Promise<T> {
    const end = Date.now() + 12000;
    while (Date.now() < end) {
      const value = read();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error(`${label} ${host.textContent?.slice(0, 400)}`);
  }

  const button = (label: string, scope: ParentNode = host) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => !b.disabled && b.textContent?.trim().startsWith(label)
    );
  const click = async (label: string, scope: ParentNode = host) =>
    (await wait(() => button(label, scope), `${label} missing`)).click();
  const attemptDeparture = () => {
    if (!guard) throw Error('Navigation guard missing');
    guard(() => {
      departed++;
    });
  };

  try {
    await repo.ensureBuiltinGameModules();
    root.render(createElement(GameModulesIdeView, props));
    await wait(() => host.querySelector('h1')?.textContent === 'Study Session Games', 'Public session route missing');
    await wait(
      () => host.querySelector('nav[aria-label=Breadcrumb]') && button('Installed Modules'),
      'Shared header missing'
    );
    if (!button('Import from GitHub') || button('Configure Study Session')) {
      throw Error('Header action gating mismatch on Study Session route');
    }

    await click('New Game Module');
    await wait(() => host.querySelector('nav[aria-label="Game creation steps"]'), 'Shared stepper missing');
    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await wait(
      () => host.querySelector('nav[aria-label="Game creation steps"]')?.textContent?.includes('Flashcard'),
      'Multi-type stepper summary missing'
    );
    await click('Next: Code & Live Test');
    if (host.querySelector('iframe')) {
      throw Error('Empty-by-default Session IDE auto-generated starter preview');
    }
    await click('Generate Starter');
    await wait(() => host.querySelector('iframe') && button('Finish Preview'), 'Session preview not mounted');
    const modeControl=host.querySelector<HTMLSelectElement>('select[id^="ide-session-progression-"]');
    if(modeControl?.value!=='completion'||[...modeControl.options].some(o=>o.value==='standard'))throw Error('Unmarked Session must default to Completion without Normal');

    const explorer = await wait(
      () => host.querySelector('[aria-label="Project Explorer"]'),
      'Shared File Explorer missing'
    );
    const press = async (label: string) =>
      (
        await wait(
          () => explorer.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`),
          `Missing ${label}`
        )
      ).click();
    const fill = (input: HTMLInputElement, value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    await press('New File');
    fill(
      await wait(() => host.querySelector<HTMLInputElement>('#ide-new-file-input'), 'File input missing'),
      'src/helper.js'
    );
    await press('Create File');
    await wait(() => explorer.querySelector('button[aria-label="Duplicate src/helper.js"]'), 'New file missing');
    await press('Duplicate src/helper.js');
    await wait(
      () => explorer.querySelector('button[aria-label="Rename src/helper.copy.js"]'),
      'Duplicate missing'
    );
    await press('Rename src/helper.copy.js');
    fill(
      await wait(
        () => explorer.querySelector<HTMLInputElement>('input[aria-label="Rename src/helper.copy.js"]'),
        'Rename input missing'
      ),
      'src/renamed.js'
    );
    await press('Confirm rename');
    await wait(() => explorer.querySelector('button[aria-label="Delete src/renamed.js"]'), 'Rename missing');
    await press('Delete src/renamed.js');
    await wait(() => !explorer.querySelector('button[aria-label="Delete src/renamed.js"]'), 'Delete missing');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }));
    const quick = await wait(() => document.querySelector('[aria-label="Quick Open File"]'), 'Quick Open shortcut missing');
    fill(
      await wait(() => quick.querySelector<HTMLInputElement>('#ide-quick-open-input'), 'Quick Open filter missing'),
      'main.js'
    );
    await click('main.js', quick);
    const editor = await wait(
      () => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Code editor for src/main.js"]'),
      'Quick Open did not select entry'
    );

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })
    );
    await wait(
      () => document.activeElement?.id === 'ide-project-search-input',
      'Project search shortcut missing'
    );
    (await wait(()=>host.querySelector<HTMLButtonElement>('button[aria-label="Keyboard Shortcuts"]:not(:disabled)'),'Keyboard Shortcuts control missing')).click();
    const keys = await wait(
      () => document.querySelector('[aria-label="IDE Keyboard Shortcuts"]'),
      'Shortcut guide missing'
    );
    keys.querySelector<HTMLButtonElement>('[aria-label="Close Shortcuts"]')!.click();

    // Switch live preview to Manual mode so pending draft changes remain queued until Run Session / Run Stage.
    const autoRunBtn = await wait(
      () => host.querySelector<HTMLButtonElement>('button[title="Automatically reload stage when code changes"]'),
      'Auto-Run toggle missing'
    );
    autoRunBtn.click();
    await wait(() => button('Manual'), 'Manual mode toggle failed');

    const original = editor.value;
    const update = (value: string) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, value);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    };
    update(
      "console.log('SESSION_LOG_FIXTURE');console.warn('SESSION_WARN_FIXTURE');console.info({hidden:'not serialized'});console.error('SESSION_NONFATAL_FIXTURE');\n" +
        original
    );
    await wait(
      () => host.textContent?.includes('Draft changed. Click Run Stage or Run Session'),
      'Preview did not retain committed revision'
    );
    await click('Run Stage');
    const consolePanel = host.querySelector('[aria-label="IDE Problems and Console"]')!;
    await click('Console', consolePanel);
    await wait(
      () => consolePanel.textContent?.includes('SESSION_NONFATAL_FIXTURE'),
      'Preview console output missing'
    );
    if (
      !consolePanel.textContent?.includes('SESSION_LOG_FIXTURE') ||
      !consolePanel.textContent?.includes('SESSION_WARN_FIXTURE') ||
      !consolePanel.textContent?.includes('[object]') ||
      consolePanel.textContent?.includes('not serialized')
    ) {
      throw Error('Console payload or object boundary mismatch');
    }
    await wait(() => button('Finish Preview'), 'console.error incorrectly stopped preview');

    const frame = host.querySelector('iframe')!;
    const token = frame.srcdoc.match(/const token="([^"]+)"/)?.[1];
    if (!token) throw Error('Preview fixture token missing');
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'null',
        source: window,
        data: {
          type: 'STUDYVERSE_SESSION_CONSOLE',
          version: 1,
          token,
          level: 'error',
          text: 'FORGED_CONSOLE_FIXTURE',
        },
      })
    );
    await new Promise((r) => setTimeout(r, 50));
    if (consolePanel.textContent?.includes('FORGED_CONSOLE_FIXTURE')) {
      throw Error('Wrong-source console accepted');
    }

    await click('Clear', consolePanel);
    await wait(() => consolePanel.textContent?.includes('Console (0)'), 'Clear console failed');

    update("throw Error('SESSION_FATAL_FIXTURE');\n" + original);
    await click('Run Stage');
    await wait(() => consolePanel.textContent?.includes('SESSION_FATAL_FIXTURE'), 'Fatal preview error missing in console');

    update(original);
    await click('Run Stage');
    await wait(() => button('Finish Preview') && consolePanel.textContent?.includes('Console (0)'), 'Preview recovery or console reset missing');

    const name = await wait(() => host.querySelector<HTMLInputElement>('#ide-mod-name'), 'Game name missing');
    fill(name, 'Shared route session');
    await wait(() => host.textContent?.includes('Unsaved changes'), 'Dirty state missing');

    await click('Installed Modules');
    await click('Game Module IDE');
    await wait(() => host.querySelector<HTMLInputElement>('#ide-mod-name')?.value === 'Shared route session', 'Library switch lost draft');

    attemptDeparture();
    const dialog = await wait(() => host.querySelector('dialog[open]'), 'Route guard missing');
    await click('Cancel', dialog);
    await wait(() => !host.querySelector('dialog[open]'), 'Cancel failed');
    if (departed !== 0) throw Error('Cancelled route departure ran');

    await click('Save Module');
    await wait(() => repo.listSessionSourceProjects()[0]?.name === 'Shared route session', 'Shared route save missing');
    if (!repo.listSessionSourceProjects()[0].files?.some((f) => f.path === 'src/helper.js')) {
      throw Error('Explorer changes not saved');
    }

    await click('Details');
    await wait(() => button('Install into Study Session'), 'Details install control missing');
    await click('Install into Study Session');
    await wait(
      () => repo.listSessionSourceProjects()[0]?.installed && button('Uninstall Module'),
      'Shared route install missing'
    );
    if (refreshes < 2 || configured !== 0) throw Error('Host callback mismatch');

    attemptDeparture();
    if (Number(departed) !== 1) throw Error('Clean route departure blocked');

    root.render(createElement(GameModulesIdeView, { ...props, integrationType: 'standard_study', modules: repo.listGameModules() }));
    await wait(() => host.querySelector('h1')?.textContent === 'Standard Study Games', 'Standard route did not return');
    if (host.textContent?.includes('Shared route session')) throw Error('Session draft leaked into Standard');
  } finally {
    root.unmount();
    host.remove();
    db.close();
  }
}
