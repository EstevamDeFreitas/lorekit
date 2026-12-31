import { Component, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withHashLocation } from '@angular/router';
import type { StoryDetail, StoryMessage } from '@lorekit/ironpaw';
import { StoryPageComponent } from './app/pages/stories/story-page/story-page.component';
import { ButtonComponent } from './app/components/button/button.component';
import { AuthService } from './app/services/auth.service';
import { StoryClientService } from './app/services/story-client.service';
import { StoryNavigationService } from './app/services/story-navigation.service';
import { StoryNotificationsService } from './app/services/story-notifications.service';
import { StorySharingService } from './app/services/story-sharing.service';
import { TabManagerService } from './app/services/tab-manager.service';

const storyId = 'preview';
const createdAt = new Date().toISOString();
const detail: StoryDetail = {
  story: { version: 1, id: storyId, ownerUserId: 'owner', title: 'As lanternas do porto',
    sequence: '0', createdAt, updatedAt: createdAt },
  member: { storyId, userId: 'reader', role: 'participant', sound: false, external: false, readCursor: '0', seen: [] },
  scenes: ['A travessia', 'O farol'].map((title, i) => ({
    title, storyId, id: String(i + 1), position: String(i + 1), createdAt,
  })),
  speakers: ['Lia', 'Tomás'].map((name, i) => ({
    id: name, storyId, sceneId: null, kind: 'character', publisherUserId: 'owner',
    revision: { id: name, speakerId: name, storyId, number: 1, name, createdAt,
      color: i ? '#facc15' : '#93c5fd', portraitAssetId: null,
      mechanics: { kind: 'character', actions: [], vitals: {
        current: i ? 4 : 8, maximum: 8, temporary: null, conditions: i ? ['Cansado'] : [],
        resistance: { current: 2, maximum: 3, temporary: null },
        mana: { current: 3, maximum: 6 }, vigor: { current: 2, maximum: 4 },
      } },
    },
  })),
};

const messages = signal<StoryMessage[]>([]);
function append(text: string, sceneId: string, speakerId?: string) {
  const index = messages().length;
  const speaker = (detail.speakers.find(s => s.id === speakerId) ?? detail.speakers[index % 2]!).revision;
  const id = String(index + 1);
  messages.update(items => [...items, {
    version: 1, id, sequence: id, storyId, sceneId, operationId: id,
    authorUserId: 'owner', authorName: 'Narrador', speaker, text,
    assets: [], roll: null, createdAt: new Date().toISOString(), editedAt: null,
  }]);
}
[
  'A maré virou. Temos até o amanhecer para chegar à ilha.',
  'Então por que todos os barcos estão voltando?',
  'Olhe para o alto da torre. A luz está piscando em grupos de três.',
  'Três curtas, três longas… Alguém está pedindo socorro.',
  'O portão está aberto. A corrente foi cortada há pouco e ainda há marcas de água nos degraus.',
  'Vou pegar a lanterna. Fique de olho na escada.',
].forEach((text, i) => append(text, i < 2 ? '1' : '2'));

const warning = signal('');
const status = signal<'offline' | 'connecting'>('offline');
function unavailable(): never { throw new Error('Ação indisponível na prévia local.'); }
const client = {
  current: signal(detail), messages, status, cache: { warning }, error: signal(''),
  drafts: new Map(), saveDraft() {}, deleteDraft() {}, async flushDraftWrites() {},
  canWrite: () => false, viewingLatest: () => true, scope: () => null,
  loading: () => false, uncertain: () => [], hasOlder: () => false,
  heartbeat() {}, async markRead() {}, async latest() {}, async scene() {},
  requireOnline: unavailable, export: unavailable, api: { preferences: unavailable },
  connect() {
    status.set('connecting');
    setTimeout(() => status.set('offline'), 1500);
  },
};

@Component({
  selector: 'app-root',
  imports: [StoryPageComponent, ButtonComponent],
  styles: [`
    :host { display: flex; flex-direction: column; height: 100dvh; background: #18181b; }
    header { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; padding: .3rem .6rem; color: #facc15; font-size: .75rem; }
    app-story-page { flex: 1; min-height: 0; }
  `],
  template: `
    <header>
      Prévia local
      <app-button nativeType="button" size="xs" label="Simular fala" (click)="simulate()" />
      <app-button nativeType="button" size="xs" buttonType="secondary" label="Alerta" (click)="alert()" />
    </header>
    <app-story-page />
  `,
})
class PreviewComponent {
  readonly page = viewChild.required(StoryPageComponent);
  private count = 0;
  alert() { warning.set('Aviso de teste ' + ++this.count + ' · Esta sessão não salva alterações.'); }
  simulate() {
    const page = this.page();
    append(page.text.value.trim() || 'Ouvi passos no andar de cima.', page.sceneId() || '2', page.speakerId());
    page.text.setValue('');
  }
}

bootstrapApplication(PreviewComponent, {
  providers: [
    provideRouter([{ path: '**', children: [] }], withHashLocation()),
    { provide: StoryClientService, useValue: client },
    { provide: AuthService, useValue: { user: signal({ id: 'reader' }) } },
    { provide: StoryNavigationService, useValue: { target: signal(null) } },
    { provide: StoryNotificationsService, useValue: {
      soundReady: () => false, pushState: () => 'Simulação local',
      enablePush: () => warning.set('Notificações externas desativadas na prévia.'),
      enableSound: () => warning.set('Som desativado na prévia.'),
    } },
    { provide: StorySharingService, useValue: {} },
    { provide: TabManagerService, useValue: {} },
  ],
}).catch(console.error);
