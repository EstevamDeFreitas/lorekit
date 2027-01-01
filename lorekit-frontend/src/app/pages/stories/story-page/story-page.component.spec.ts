import { By } from '@angular/platform-browser';
import { StoryImageComponent } from '../story-image/story-image.component';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Dialog } from '@angular/cdk/dialog';
import { PersonalizationComponent } from '../../../components/personalization/personalization.component';
import { Component, signal, ViewChild, ViewContainerRef } from '@angular/core';
import { provideRouter } from '@angular/router';
import { StoryPageComponent } from './story-page.component';
import { StoryClientService } from '../../../services/story-client.service';
import { StoryNotificationsService } from '../../../services/story-notifications.service';
import { StorySharingService } from '../../../services/story-sharing.service';
import { AuthService } from '../../../services/auth.service';
import { StoryNavigationService } from '../../../services/story-navigation.service';
import { TabManagerService } from '../../../services/tab-manager.service';
import { FLUSH_PENDING_SAVES_EVENT } from '../../../utils/pending-save-event';
import { WorkspaceTabViewHostService } from '../../../services/workspace-tab-view-host.service';
import {
  WORKSPACE_TAB_CONTEXT,
  WorkspaceTabContext,
} from '../../../models/workspace-tab-context';
import type {
  StoryDetail,
  StoryMessage,
  StoryMessageInput,
} from '@lorekit/ironpaw';

@Component({ template: '<ng-container #outlet />' })
class StoryTabTestHost {
  @ViewChild('outlet', { read: ViewContainerRef }) outlet!: ViewContainerRef;
}

@Component({ template: 'Outra aba' })
class OtherTabTestComponent {}

describe('Story RP screen', () => {
  const storyId = crypto.randomUUID(),
    sceneId = crypto.randomUUID(),
    account = crypto.randomUUID();
  const revision = {
    id: crypto.randomUUID(),
    storyId,
    speakerId: crypto.randomUUID(),
    number: 1,
    name: 'Guarda',
    color: '#ffffff',
    portraitAssetId: null,
    mechanics: null,
    createdAt: '',
  };
  const detail: StoryDetail = {
    story: {
      version: 1,
      id: storyId,
      ownerUserId: account,
      title: 'Uma História',
      sequence: '0',
      createdAt: '',
      updatedAt: '',
    },
    member: {
      storyId,
      userId: account,
      role: 'owner',
      readCursor: '0',
      seen: [],
      sound: true,
      external: true,
    },
    scenes: [
      { id: sceneId, storyId, title: 'Uma cena', position: '1', createdAt: '' },
    ],
    speakers: [
      {
        id: revision.speakerId,
        storyId,
        sceneId,
        kind: 'incidental',
        publisherUserId: account,
        revision,
      },
    ],
  };
  function mockClient() {
    const canWrite = signal(false);
    const drafts = new Map();
    return {
      current: signal(detail),
      messages: signal([]),
      summaries: signal([]),
      canWrite,
      status: signal('offline'),
      viewingLatest: signal(true),
      scope: signal(null),
      error: signal(''),
      uncertain: signal([]),
      loading: signal(false),
      hasOlder: signal(false),
      cache: { warning: signal('') },
      drafts,
      saveDraft: (id: string, draft: unknown) => drafts.set(id, draft),
      deleteDraft: (id: string) => drafts.delete(id),
      flushDraftWrites: jasmine.createSpy('flushDraftWrites').and.resolveTo(),
      heartbeat: jasmine.createSpy('heartbeat'),
      refreshCurrent: jasmine.createSpy('refreshCurrent').and.resolveTo(),
      api: {
        updateNpcState: jasmine.createSpy('updateNpcState').and.resolveTo(),
        updateAppearance: jasmine.createSpy('updateAppearance').and.resolveTo(),
      },
      markRead: jasmine.createSpy('read'),
      send: jasmine.createSpy('send'),
      initialize: jasmine.createSpy('initialize').and.resolveTo(),
      open: jasmine.createSpy('open').and.resolveTo(),
      requireOnline: () => {
        if (!canWrite()) throw new Error('Conecte para enviar.');
      },
    };
  }
  let client: ReturnType<typeof mockClient>;
  let tab: WorkspaceTabContext;
  let navigationTarget = signal<{ id: string | null; sceneId: string | null; assetId: string | null; token: string | null } | null>(null);
  let user = signal({ id: account });
  beforeEach(async () => {
    client = mockClient();
    user = signal({ id: account });
    navigationTarget.set(null);
    tab = new WorkspaceTabContext('story-tab');
    tab.setActive(true);
    await TestBed.configureTestingModule({
      imports: [StoryPageComponent, StoryTabTestHost, OtherTabTestComponent],
      providers: [
        provideRouter([]),
        { provide: StoryNavigationService, useValue: { target: navigationTarget } },
        { provide: TabManagerService, useValue: { openTab: jasmine.createSpy('openTab') } },
        { provide: WORKSPACE_TAB_CONTEXT, useValue: tab },
        { provide: StoryClientService, useValue: client },
        { provide: StorySharingService, useValue: {
          sheetSources: jasmine.createSpy('sheetSources').and.resolveTo([]),
          sources: jasmine.createSpy('sources').and.resolveTo([]),
          preview: jasmine.createSpy('preview'),
          publish: jasmine.createSpy('publish').and.resolveTo({ id: revision.speakerId }),
        } },
        {
          provide: StoryNotificationsService,
          useValue: { soundReady: signal(false), pushState: signal('') },
        },
        { provide: AuthService, useValue: { user } },
      ],
    }).compileComponents();
  });
  it('expires floating alerts and clears the session history from the bell', fakeAsync(() => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    client.error.set('Falha temporária');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.banner')?.textContent).toContain('Falha temporária');
    tick(10000);
    fixture.detectChanges();
    expect(root.querySelector('.banner')).toBeNull();
    root.querySelector<HTMLButtonElement>('.session-header button[aria-label="Notificações"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.alert-history')?.textContent).toContain('Falha temporária');
    root.querySelector<HTMLButtonElement>('.alert-history + app-button button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.alert-history')).toBeNull();
    fixture.destroy();
  }));

  it('accepts original dropped images and rejects unsupported files before attaching', () => {
    client.canWrite.set(true);
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.openAttachments();
    fixture.detectChanges();
    const dialog = TestBed.inject(Dialog);
    const zone = document.querySelector('app-image-uploader .border-dashed')!;
    const drop = (...files: File[]) => {
      const dataTransfer = new DataTransfer();
      files.forEach(file => dataTransfer.items.add(file));
      zone.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }));
      fixture.detectChanges();
    };
    const image = new File(['image'], 'map.png', { type: 'image/png' });
    drop(new File(['invalid'], 'map.txt', { type: 'text/plain' }));
    expect(page.attachments()).toEqual([]);
    drop(image, image, image, image, image);
    expect(page.attachments()).toEqual([]);
    drop(image, new File(['image'], 'map.webp', { type: 'image/webp' }));
    expect(dialog.openDialogs.length).toBe(0);
    expect(page.attachments().map(a => a.file.name)).toEqual(['map.png', 'map.webp']);
    fixture.destroy();
  });

  it('renders cached scenes and blocks online mutations', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.session-header .connection + .reconnect-button')).toBeTruthy();
    expect(root.querySelector('.connection')?.textContent).toContain('Somente consulta');
    expect(root.querySelector('.reconnect-button + app-icon-button + .header-menu')).toBeTruthy();
    expect(root.querySelector('.connection-info')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Uma cena');
    const buttons = fixture.nativeElement.querySelectorAll(
      'button',
    ) as NodeListOf<HTMLButtonElement>;
    const createSceneButton = Array.from(buttons).find(button =>
      button.textContent?.includes('Nova cena'),
    );
    expect(createSceneButton).toBeDefined();
    expect(createSceneButton?.disabled).toBeTrue();
    fixture.componentInstance.sceneId.set(sceneId);
    fixture.componentInstance.speakerId.set(revision.speakerId);
    fixture.componentInstance.text.setValue('Rascunho');
    await fixture.componentInstance.send();
    expect(client.send).not.toHaveBeenCalled();
    expect(fixture.componentInstance.text.value).toBe('Rascunho');
    fixture.destroy();
  });
  it('shows the shared NPC portrait in the tracker only when the revision includes one', () => {
    const portraitAssetId = crypto.randomUUID();
    const speaker = { ...detail.speakers[0]!, kind: 'npc' as const };
    client.current.set({ ...detail, speakers: [speaker] });
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.componentInstance.sceneId.set(sceneId);
    fixture.detectChanges();
    const portrait = () => fixture.debugElement.query(By.css('.combatant-heading story-image'));
    expect(portrait()).toBeNull();
    client.current.set({ ...detail, speakers: [{ ...speaker, revision: { ...revision, portraitAssetId } }] });
    fixture.detectChanges();
    const image = portrait().componentInstance as StoryImageComponent;
    expect(image.storyId()).toBe(storyId);
    expect(image.assetId()).toBe(portraitAssetId);
    expect(image.avatar()).toBeTrue();
    expect(image.description()).toBe('Retrato de Guarda');
    fixture.destroy();
  });

  it('groups characters before NPCs and lets a guest edit state from the card', async () => {
    const npcId = crypto.randomUUID();
    const characterId = crypto.randomUUID();
    client.current.set({
      ...detail,
      member: { ...detail.member, role: 'participant' },
      npcStates: [{ sceneId, speakerId: npcId, revision: 1, current: 3, conditions: ['Ferido'], resistances: 'Frio' }],
      speakers: [
        { ...detail.speakers[0]!, id: npcId, kind: 'npc', revision: { ...revision, speakerId: npcId, name: 'Guarda' } },
        { ...detail.speakers[0]!, id: characterId, kind: 'character', sceneId: null,
          revision: { ...revision, speakerId: characterId, name: 'Heroína', color: '#7d91ff',
            mechanics: { kind: 'character', actions: [], vitals: {
              current: 1, maximum: 5, temporary: null, conditions: [],
              resistance: { current: 0, maximum: 3, temporary: null },
              mana: { current: 3, maximum: 6 }, vigor: { current: 0, maximum: 4 },
            } } } },
      ],
    });
    client.canWrite.set(true);
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.componentInstance.sceneId.set(sceneId);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.style.width = '570px';
    expect(getComputedStyle(host.querySelector('.scene-workspace')!).flexDirection).toBe('column-reverse');
    const tracker = host.querySelector('.combat-panel')!;
    fixture.componentInstance.backgroundUrl.set('assets/lorekit-logo.png');
    fixture.detectChanges();
    const workspace = host.querySelector('.story-session')!;
    expect(workspace.querySelector('.session-header')).toBeTruthy();
    expect(workspace.contains(tracker)).toBeTrue();
    expect(getComputedStyle(workspace).backgroundImage).toContain('lorekit-logo.png');
    expect(getComputedStyle(host.querySelector('.timeline')!).backgroundImage).toBe('none');
    const toggle = host.querySelector<HTMLButtonElement>('.tracker-toggle button')!;
    if (matchMedia('(max-width: 760px)').matches) {
      expect(tracker.parentElement!.inert).toBeTrue();
      toggle.click();
      fixture.detectChanges();
    } else {
      expect(getComputedStyle(toggle.parentElement!).display).toBe('none');
    }
    expect(tracker.parentElement!.inert).toBeFalse();
    host.querySelector<HTMLButtonElement>('.combat-header button[title="Recolher painel da cena"]')!.click();
    fixture.detectChanges();
    expect(tracker.parentElement!.inert).toBeTrue();
    const reopen = matchMedia('(max-width: 760px)').matches
      ? toggle : host.querySelector<HTMLButtonElement>('.tracker-reopen button')!;
    reopen.click();
    fixture.detectChanges();
    expect(tracker.parentElement!.inert).toBeFalse();
    const list = host.querySelector('.combat-list')!;
    expect(getComputedStyle(list).overflowY).toBe('auto');
    expect(Array.from(list.children).map(element => element.tagName)).toEqual(['ARTICLE', 'HR', 'ARTICLE']);
    expect(list.children.item(0)?.textContent).toContain('Heroína');
    const resources = list.children.item(0)?.querySelector('.combat-resources');
    expect(resources?.querySelector('[data-life-status="critical"]')?.textContent).toContain('1 / 5');
    expect(resources?.children.item(1)?.textContent).toContain('PR');
    expect(resources?.children.item(1)?.textContent).toContain('0 / 3');
    expect(resources?.querySelector('.combat-resource--mana')?.textContent).toContain('3 / 6');
    expect(resources?.querySelector('.combat-resource--vigor')?.textContent).toContain('0 / 4');
    expect(list.children.item(2)?.textContent).toContain('Guarda');
    expect(list.textContent).not.toContain('Rolagem avulsa');
    expect(host.querySelector('.combat-footer')?.textContent).toContain('Rolagem avulsa');
    const button = Array.from(list.children.item(2)!.querySelectorAll('button'))
      .find(candidate => candidate.textContent?.includes('Condições e resistências'))!;
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    fixture.detectChanges();
    expect(list.children.item(2)?.textContent).toContain('Ferido');
    expect(list.children.item(2)?.textContent).toContain('Frio');
    const edit = Array.from(list.children.item(2)!.querySelectorAll('button'))
      .find(candidate => candidate.textContent?.includes('Editar estado'))!;
    edit.click();
    fixture.detectChanges();
    fixture.componentInstance.npcLife.setValue(2);
    fixture.componentInstance.npcResistancePoints.setValue(1);
    await fixture.componentInstance.saveNpc();
    expect(client.api.updateNpcState).toHaveBeenCalledWith(storyId, sceneId, npcId,
      jasmine.objectContaining({ revision: 1, current: 2, resistancePoints: 1, conditions: ['Ferido'], resistances: 'Frio' }));
  });
  it('opens story actions as dismissible dialogs and rolls as a compact non-modal panel', () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.panel.set('scene');
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(component.panel()).toBe('none');
    component.panel.set('roll');
    fixture.detectChanges();
    const roll = fixture.nativeElement.querySelector('#story-roll-panel') as HTMLElement;
    expect(roll.getAttribute('role')).toBe('region');
    expect(roll.getAttribute('aria-modal')).toBeNull();
    expect(roll.textContent).toContain('Rolagem tática');
    roll.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.panel()).toBe('none');
    fixture.destroy();
  });
  it('reloads the existing published character using the linked source', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    const component = fixture.componentInstance;
    const sharing = TestBed.inject(StorySharingService);
    const character = { ...detail.speakers[0]!, kind: 'character' as const };
    const source = { id: 'character-source', kind: 'character' as const, name: 'Heroína' };
    const preview = { source, name: source.name, color: '#ffffff', portrait: null, mechanics: null };
    (sharing.preview as jasmine.Spy).and.returnValue(preview);
    await component.reloadSpeaker(character);
    expect(component.error()).toContain('origem local');
    const key = `story-source:${storyId}:${character.id}`;
    localStorage.setItem(key, JSON.stringify(source));
    try {
      await component.reloadSpeaker(character);
      expect(sharing.preview).toHaveBeenCalledWith(source);
      expect(sharing.publish).toHaveBeenCalledWith(preview, character.revision.name,
        character.revision.color, false, [], character.sceneId, character.id);
    } finally {
      localStorage.removeItem(key);
      fixture.destroy();
    }
  });
  it('rolls for a sidebar character without changing the composer speaker', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    const component = fixture.componentInstance;
    client.canWrite.set(true);
    const mechanics = { kind: 'character' as const, actions: [{ id: 'perception', name: 'Percepção', attribute: 'PERCEPTION', description: '', skillLevel: 1, sourceLabel: 'Percepção', sourceValue: 2, impacts: [] }] };
    client.current.update(current => ({ ...current, speakers: [{ ...current.speakers[0], kind: 'character', revision: { ...revision, mechanics } }] }));
    fixture.detectChanges();
    component.sceneId.set(sceneId);
    component.speakerId.set('');
    component.openRoll(revision.speakerId, null);
    fixture.detectChanges();
    client.send.and.resolveTo({ id: 'result' } as StoryMessage);
    await component.send(true);
    expect(component.speakerId()).toBe('');
    expect(client.send).toHaveBeenCalledWith(jasmine.objectContaining({ speakerId: revision.speakerId, actionId: 'perception' }), true);
    fixture.destroy();
  });

  it('uses a scene accent and picks only explicitly marked background attachments', () => {
    client.current.set({
      ...detail,
      story: { ...detail.story, color: '#334455' },
      scenes: [{ ...detail.scenes[0]!, color: '#886644' }],
    });
    const fixture = TestBed.createComponent(StoryPageComponent);
    const component = fixture.componentInstance;
    component.sceneId.set(sceneId);
    expect(component.appearanceAccent()).toBe('#886644');
    component.sceneId.set('');
    expect(component.appearanceAccent()).toBe('#334455');
    const assets = [
      { id: 'first', useAsBackground: true },
      { id: 'second', useAsBackground: true },
      { id: 'legacy' },
    ] as StoryMessage['assets'];
    expect(component.backgroundForMessage({ assets } as StoryMessage)).toBe('second');
    expect(component.backgroundForMessage({ assets: assets.slice(2) } as StoryMessage)).toBeNull();
  });

  it('opens the entity personalization dialog and saves the scene color through Stories', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    client.canWrite.set(true);
    fixture.componentInstance.sceneId.set(sceneId);
    const dialog = TestBed.inject(Dialog);
    fixture.componentInstance.openAppearance(true);
    const content = dialog.openDialogs.at(-1)?.componentInstance as PersonalizationComponent;
    expect(content).toBeInstanceOf(PersonalizationComponent);
    expect(content.shared?.background).toBeUndefined();
    content.onHexInput('#456789');
    await content.savePersonalization();
    expect(client.api.updateAppearance).toHaveBeenCalledWith(storyId, jasmine.objectContaining({ sceneId, color: '#456789' }));
    expect(dialog.openDialogs.length).toBe(0);
  });

  it('only offers linked characters visible in the current scene', async () => {
    const elsewhere = crypto.randomUUID();
    const here = { ...detail.speakers[0]!, kind: 'character' as const };
    const away = { ...here, id: crypto.randomUUID(), sceneId: elsewhere };
    const npc = { ...here, id: crypto.randomUUID(), kind: 'npc' as const };
    const speakers = [here, away, npc];
    const sharing = TestBed.inject(StorySharingService);
    (sharing.sheetSources as jasmine.Spy).and.resolveTo([
      ...speakers.map(speaker => ({ id: speaker.id, kind: 'character', name: 'Ficha' })),
      { id: crypto.randomUUID(), kind: 'character', name: 'Apenas na biblioteca' },
    ]);
    client.current.set({ ...detail, speakers });
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    for (const speaker of speakers)
      localStorage.setItem(`story-sheet:${storyId}:${speaker.id}`, speaker.id);
    try {
      await component.openSheetSharing();
      fixture.detectChanges();
      expect(component.sheetCharacters().map(entry => entry.speaker.id)).toEqual([here.id]);
      expect(fixture.nativeElement.querySelectorAll('.sheet-character').length).toBe(1);
      component.sceneId.set(elsewhere);
      expect(component.sheetCharacters().map(entry => entry.speaker.id)).toEqual([away.id]);
    } finally {
      for (const speaker of speakers) localStorage.removeItem(`story-sheet:${storyId}:${speaker.id}`);
      fixture.destroy();
    }
  });

  it('leaves the story untouched when a field preview is dismissed and sends only the confirmed field', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const field = { character: 'Heroína', label: 'Reputação', value: 'Aliada da guilda' };
    client.canWrite.set(true);
    client.send.and.resolveTo({ id: 'published' } as StoryMessage);
    component.sceneId.set(sceneId);
    component.speakerId.set(revision.speakerId);
    component.panel.set('sheet-field');
    component.selectSheetField(field);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.sheet-field-card')?.textContent).toContain(field.value);
    component.closePanel();
    expect(client.send).not.toHaveBeenCalled();
    component.panel.set('sheet-field');
    component.selectSheetField(field);
    await component.shareSheetField();
    expect(client.send).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ sheetField: field, sceneId, assetIds: [] }), false,
    );
  });
  it('sends a named free formula without a selected speaker', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    client.canWrite.set(true);
    component.sceneId.set(sceneId);
    component.openRoll(null, null);
    component.freeRollForm.setValue({ name: 'Armadilha', formula: '2d6+3' });
    fixture.detectChanges();
    client.send.and.resolveTo({ id: 'result' } as StoryMessage);
    await component.send(true);
    expect(client.send).toHaveBeenCalledWith(jasmine.objectContaining({ kind: 'free', name: 'Armadilha', formula: '2d6+3' }), true);
    expect(component.speakerId()).toBe('');
    fixture.destroy();
  });
  it('keeps the draft and stops visibility receipts while another tab is selected', () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    fixture.componentInstance.text.setValue('Rascunho preservado');
    tab.setActive(false);
    fixture.detectChanges();
    expect(client.heartbeat).toHaveBeenCalledWith(false);
    tab.setActive(true);
    fixture.detectChanges();
    expect(fixture.componentInstance.text.value).toBe('Rascunho preservado');
    fixture.destroy();
  });
  it('keeps queued lines and the current composer text when the story tab is inactive', () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.sceneId.set(sceneId);
    component.speakerId.set(revision.speakerId);
    component.text.setValue('Fala na fila');
    component.addComposerMessage();
    component.text.setValue('Texto ainda em edição');
    tab.setActive(false);
    fixture.detectChanges();
    tab.setActive(true);
    fixture.detectChanges();
    expect(component.queuedMessages().map(line => line.text)).toEqual(['Fala na fila']);
    expect(component.text.value).toBe('Texto ainda em edição');
    fixture.destroy();
  });
  it('preserves the actual story view and its unsent text across workspace tab switches', () => {
    const fixture = TestBed.createComponent(StoryTabTestHost);
    fixture.detectChanges();
    const host = TestBed.inject(WorkspaceTabViewHostService);
    const outlet = fixture.componentInstance.outlet;
    const storyTab = { id: 'story-real', title: 'Histórias', icon: '', entityType: 'view' as const, entityId: 'stories', paneId: 'pane', isDirty: false, resolvedComponent: StoryPageComponent };
    const otherTab = { ...storyTab, id: 'other', entityId: 'other', resolvedComponent: OtherTabTestComponent };
    host.activate(storyTab, outlet, true, {});
    const textarea = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'Mensagem ainda não enviada';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    host.activate(otherTab, outlet, true, {});
    fixture.detectChanges();
    host.activate(storyTab, outlet, true, {});
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('textarea')).toBe(textarea);
    expect(textarea.value).toBe('Mensagem ainda não enviada');
    host.invalidateAll();
    fixture.destroy();
  });
  it('restores unsent text and queued lines if the story view is recreated in the same session', () => {
    const first = TestBed.createComponent(StoryPageComponent);
    first.detectChanges();
    first.componentInstance.sceneId.set(sceneId);
    first.componentInstance.speakerId.set(revision.speakerId);
    first.componentInstance.text.setValue('Fala aguardando');
    first.componentInstance.addComposerMessage();
    first.componentInstance.text.setValue('Ainda escrevendo');
    first.destroy();

    const reopened = TestBed.createComponent(StoryPageComponent);
    reopened.detectChanges();
    expect(reopened.componentInstance.text.value).toBe('Ainda escrevendo');
    expect(reopened.componentInstance.queuedMessages().map(line => line.text)).toEqual(['Fala aguardando']);
    reopened.destroy();
  });
  it('keeps the saved draft when refreshing again while the story is loading', async () => {
    const draft = { accountId: account, text: 'Rascunho protegido', sceneId, speakerId: revision.speakerId,
      queuedMessages: [], attachments: [{ id: 'draft-image', file: new File([], 'cena.png'),
        uploaded: false, useAsBackground: true }] };
    client.drafts.set(storyId, draft);
    let finishOpen!: () => void;
    client.open.and.returnValue(new Promise<void>(resolve => { finishOpen = resolve; }));
    navigationTarget.set({ id: storyId, sceneId: null, assetId: null, token: null });
    const first = TestBed.createComponent(StoryPageComponent);
    first.detectChanges();
    expect(first.componentInstance.text.value).toBe('Rascunho protegido');
    await Promise.resolve();
    first.destroy();
    expect(client.drafts.get(storyId)?.text).toBe('Rascunho protegido');
    const reopened = TestBed.createComponent(StoryPageComponent);
    reopened.detectChanges();
    expect(reopened.componentInstance.text.value).toBe('Rascunho protegido');
    expect(reopened.componentInstance.attachments()[0]?.useAsBackground).toBeTrue();
    finishOpen();
    await Promise.resolve();
    reopened.destroy();
  });
  it('waits for the draft write when the workspace flushes before a refresh', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    fixture.componentInstance.text.setValue('Texto antes de atualizar');
    let finish!: () => void;
    client.flushDraftWrites.and.returnValue(new Promise<void>(resolve => { finish = resolve; }));
    const detail = { tabId: 'story-tab', flushes: [] as Promise<unknown>[] };
    window.dispatchEvent(new CustomEvent(FLUSH_PENDING_SAVES_EVENT, { detail }));
    expect(client.drafts.get(storyId)?.text).toBe('Texto antes de atualizar');
    expect(detail.flushes.length).toBe(1);
    finish();
    await Promise.all(detail.flushes);
    fixture.destroy();
  });
  it('does not save a detached old-account draft into the next session when the tab closes', () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges(); fixture.componentInstance.text.setValue('Rascunho privado');
    client.drafts.clear(); user.set({ id: crypto.randomUUID() });
    fixture.destroy();
    expect(client.drafts.size).toBe(0);
  });
  it('allows every participant to select shared locutors and safely previews markup', () => {
    const fixture = TestBed.createComponent(StoryPageComponent),
      component = fixture.componentInstance;
    component.sceneId.set(sceneId);
    component.speakerId.set(revision.speakerId);
    expect(component.selectedSpeaker()?.revision.name).toBe('Guarda');
    expect(component.preview()).toBeNull();
    expect(
      component.renderText('<img src=x onerror=alert(1)> **texto**'),
    ).toContain('&lt;img');
    expect(component.renderText('**texto**')).toContain(
      '<strong>texto</strong>',
    );
    fixture.destroy();
  });
  it('rejects an empty composer before issuing a command', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent),
      component = fixture.componentInstance;
    client.canWrite.set(true);
    component.sceneId.set(sceneId);
    component.speakerId.set(revision.speakerId);
    await component.send();
    expect(client.send).not.toHaveBeenCalled();
    expect(component.error()).toContain('Escreva uma fala');
    fixture.destroy();
  });
  it('applies a palette color to the selection and renders it safely in the preview', () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.text.setValue('**fala** <img src=x onerror=alert(1)>');
    fixture.detectChanges();
    const composer: HTMLTextAreaElement = fixture.nativeElement.querySelector('#rp-message');
    composer.setSelectionRange(0, 8);
    component.chooseTextColor('#ef4444');
    fixture.detectChanges();
    const preview: HTMLElement = fixture.nativeElement.querySelector('.text-preview > div');
    const colored = preview.querySelector('span');
    expect(colored?.style.color).toBe('rgb(239, 68, 68)');
    expect(colored?.querySelector('strong')?.textContent).toBe('fala');
    expect(preview.querySelector('img')).toBeNull();
    fixture.destroy();
  });
  it('sends staged dialogue in order with the locutor chosen for each line', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent),
      component = fixture.componentInstance,
      secondSpeakerId = crypto.randomUUID(),
      secondRevision = {
        ...revision,
        id: crypto.randomUUID(),
        speakerId: secondSpeakerId,
        name: 'Viajante',
        color: '#facc15',
      },
      secondSpeaker = {
        id: secondSpeakerId,
        storyId,
        sceneId,
        kind: 'incidental' as const,
        publisherUserId: account,
        revision: secondRevision,
      };
    client.canWrite.set(true);
    component.sceneId.set(sceneId);
    component.speakerId.set(revision.speakerId);
    component.text.setValue('A porta rangeu.');
    component.addComposerMessage();
    component.speakerId.set(secondSpeakerId);
    component.text.setValue('Quem está aí?');
    client.current.update((current) =>
      current ? { ...current, speakers: [...current.speakers, secondSpeaker] } : current,
    );
    client.send.and.returnValues(
      Promise.resolve({ id: 'message-1' } as StoryMessage),
      Promise.resolve({ id: 'message-2' } as StoryMessage),
    );

    await component.send();

    expect(client.send).toHaveBeenCalledTimes(2);
    const first = client.send.calls.argsFor(0)[0] as StoryMessageInput,
      second = client.send.calls.argsFor(1)[0] as StoryMessageInput;
    expect(first.text).toBe('A porta rangeu.');
    expect(first.speakerId).toBe(revision.speakerId);
    expect(second.text).toBe('Quem está aí?');
    expect(second.speakerId).toBe(secondSpeakerId);
    expect(component.queuedMessages().length).toBe(0);
    expect(component.text.value).toBe('');
    fixture.destroy();
  });
  it('reorders whole lines by dragging the grip without sending', async () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.sceneId.set(sceneId);
    page.speakerId.set(revision.speakerId);
    for (const text of ['A', 'B', 'C']) {
      page.text.setValue(text);
      page.addComposerMessage();
    }
    const original = page.queuedMessages()[0]!;
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.style.cssText = 'position: fixed; inset: 0; height: 95vh;';
    root.querySelector<HTMLDetailsElement>('.queued-message-list')!.open = true;
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await frame();
    const handle = root.querySelector<HTMLButtonElement>('.queued-message-order')!;
    handle.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    await frame();
    const rect = handle.getBoundingClientRect();
    const target = root.querySelectorAll('.queued-line')[1]!.getBoundingClientRect();
    const mouse = (type: string, y: number) => new MouseEvent(type, {
      bubbles: true, cancelable: true, detail: 1, buttons: type === 'mouseup' ? 0 : 1,
      clientX: rect.left + rect.width / 2, clientY: y,
    });
    handle.dispatchEvent(mouse('mousedown', rect.top + 8));
    document.dispatchEvent(mouse('mousemove', rect.top + 18));
    await frame();
    expect(root.querySelector('.cdk-drag-placeholder')).toBeTruthy();
    document.dispatchEvent(mouse('mousemove', target.top + target.height / 2));
    await frame();
    document.dispatchEvent(mouse('mouseup', target.top + target.height / 2));
    await frame();
    await frame();
    fixture.detectChanges();
    expect(page.queuedMessages().map(line => line.text)).toEqual(['B', 'A', 'C']);
    expect(page.queuedMessages()[1]).toBe(original);
    expect(client.send).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('moves queued lines by keyboard, restores the insertion point and sends in the chosen order', async () => {
    client.canWrite.set(true);
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.sceneId.set(sceneId);
    page.speakerId.set(revision.speakerId);
    for (const text of ['Fim', 'Início']) {
      page.text.setValue(text);
      page.addComposerMessage();
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector('details.queued-message-list')!.setAttribute('open', '');
    root.querySelector<HTMLButtonElement>('.queued-line app-icon-button button')!.click();
    page.text.setValue('Meio');
    root.querySelector('.queued-message-order')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    expect(page.insertionIndex()).toBe(1);
    expect(page.queuedMessages().map(line => line.text)).toEqual(['Início', 'Fim']);
    fixture.destroy();

    const reopened = TestBed.createComponent(StoryPageComponent);
    reopened.detectChanges();
    const restored = reopened.componentInstance;
    expect(restored.insertionIndex()).toBe(1);
    expect(restored.text.value).toBe('Meio');
    restored.addComposerMessage();
    expect(restored.queuedMessages().map(line => line.text)).toEqual(['Início', 'Meio', 'Fim']);
    expect(restored.insertBeforeId()).toBeNull();
    client.send.and.resolveTo({ id: 'sent' } as StoryMessage);
    await restored.send();
    expect(client.send.calls.allArgs().map(args => args[0].text)).toEqual(['Início', 'Meio', 'Fim']);
    reopened.destroy();
  });

  it('keeps the current text when cancelling insertion or removing its target', () => {
    const fixture = TestBed.createComponent(StoryPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.sceneId.set(sceneId);
    page.speakerId.set(revision.speakerId);
    page.text.setValue('Original');
    page.addComposerMessage();
    const id = page.queuedMessages()[0]!.id;
    page.selectInsertion(id);
    page.text.setValue('Nova fala');
    page.selectInsertion(null);
    expect(page.text.value).toBe('Nova fala');
    page.selectInsertion(id);
    page.removeQueuedMessage(id);
    expect(page.insertBeforeId()).toBeNull();
    expect(page.text.value).toBe('Nova fala');
    fixture.destroy();
  });

  it('edits a staged line in place without creating a duplicate', () => {
    const fixture = TestBed.createComponent(StoryPageComponent),
      component = fixture.componentInstance;
    client.canWrite.set(true);
    component.sceneId.set(sceneId);
    component.speakerId.set(revision.speakerId);
    component.text.setValue('Primeira versão.');
    component.addComposerMessage();
    const original = component.queuedMessages()[0]!;
    component.editQueuedMessage(original.id);
    expect(component.text.value).toBe('Primeira versão.');
    component.text.setValue('Versão revisada.');
    component.addComposerMessage();
    expect(component.queuedMessages()).toHaveSize(1);
    expect(component.queuedMessages()[0]?.id).toBe(original.id);
    expect(component.queuedMessages()[0]?.text).toBe('Versão revisada.');
    expect(component.editingDraftId()).toBeNull();
    fixture.destroy();
  });
});
