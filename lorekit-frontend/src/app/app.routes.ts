import { Routes } from '@angular/router';
import { isElectronRuntime } from './utils/runtime-platform';
import { webAuthGuard } from './guards/auth.guard';
import { workspaceGuard } from './guards/workspace.guard';
import { LoginComponent } from './pages/auth/login/login.component';
import { MainUiComponent } from './pages/shared/main-ui/main-ui.component';
import { storyGuard } from './guards/story.guard';

export const routes: Routes = [
  {path: '', redirectTo: 'app', pathMatch: 'full'},
  {path: 'login', component: LoginComponent},
  {
    path: 'app/cartography',
    canMatch: [isElectronRuntime],
    canActivate: [webAuthGuard, workspaceGuard],
    loadComponent: () => import('./pages/cartography/cartography.component').then(m => m.CartographyComponent),
  },
  {path: '', component: MainUiComponent, children: [
  {path: 'stories/invite/:token', canActivate: [storyGuard], loadComponent: () => import('./pages/stories/story-page/story-page.component').then(m => m.StoryPageComponent)},
  {path: 'stories/:id/assets/:assetId', canActivate: [storyGuard], loadComponent: () => import('./pages/stories/story-page/story-page.component').then(m => m.StoryPageComponent)},
  {path: 'stories/:id', canActivate: [storyGuard], loadComponent: () => import('./pages/stories/story-page/story-page.component').then(m => m.StoryPageComponent)},
  {path: 'stories', canActivate: [storyGuard], loadComponent: () => import('./pages/stories/story-page/story-page.component').then(m => m.StoryPageComponent)},
  {path: 'app', canActivate: [webAuthGuard, workspaceGuard], children: [
      { path: 'calendar', children: [
        { path: '', redirectTo: 'list', pathMatch: 'full' },
        { path: 'list', loadComponent: () => import('./pages/calendars/calendar-list/calendar-list.component').then(m => m.CalendarListComponent) },
        { path: 'edit/:calendarId', loadComponent: () => import('./pages/calendars/calendar-edit/calendar-edit.component').then(m => m.CalendarEditComponent) },
      ] },
      {path: 'world', children:[
        {path: '', loadComponent: () =>
          import('./pages/world/world-list/world-list.component')
            .then(m => m.WorldListComponent)},
        {path: 'info/:worldId', loadComponent: () =>
      import('./pages/world/world-info/world-info.component')
        .then(m => m.WorldInfoComponent)},

      ]},
      {path:'document', children:[
        {path: '', redirectTo: 'list', pathMatch: 'full'},
        {path: 'list', loadComponent: () =>
          import('./pages/documents/document-list/document-list.component')
            .then(m => m.DocumentListComponent)},
        {path: 'edit/:documentId', loadComponent: () =>
          import('./pages/documents/document-edit/document-edit.component')
            .then(m => m.DocumentEditComponent)},
      ]},
      {path:'location', children:[
        {path: '', redirectTo: 'list', pathMatch: 'full'},
        {
            path: 'list',
            loadComponent: () =>
              import('./pages/locations/location-list/location-list.component')
                .then(m => m.LocationListComponent),
          },
          {
            path: 'edit/:locationId',
            loadComponent: () =>
              import('./pages/locations/location-edit/location-edit.component')
                .then(m => m.LocationEditComponent),
          },
      ]},
      {path:'specie', children:[
        {path: '', redirectTo: 'list', pathMatch: 'full'},
        {path: 'list', loadComponent: () =>
          import('./pages/species/specie-list/specie-list.component')
            .then(m => m.SpecieListComponent),
        },
        {path: 'edit/:specieId', loadComponent: () =>
          import('./pages/species/specie-edit/specie-edit.component')
            .then(m => m.SpecieEditComponent),
        },
      ]},
      {path:'character', children:[
        {path: '', redirectTo: 'list', pathMatch: 'full'},
        {path: 'list', loadComponent: () =>
          import('./pages/characters/character-list/character-list.component')
            .then(m => m.CharacterListComponent),
        },
        {path: 'edit/:characterId', loadComponent: () =>
          import('./pages/characters/character-edit/character-edit.component')
            .then(m => m.CharacterEditComponent),
        },
      ]},
      {path:'culture', children:[
        {path: '', redirectTo: 'list', pathMatch: 'full'},
        {path: 'list', loadComponent: () =>
          import('./pages/cultures/culture-list/culture-list.component')
            .then(m => m.CultureListComponent),
        },
        {path: 'edit/:cultureId', loadComponent: () =>
          import('./pages/cultures/culture-edit/culture-edit.component')
            .then(m => m.CultureEditComponent),
        },
      ]},
      {
        path: 'organization', children: [
          {path: '', redirectTo: 'list', pathMatch: 'full'},
          {path: 'list', loadComponent: () =>
            import('./pages/organizations/organization-list/organization-list.component')
              .then(m => m.OrganizationListComponent),
          },
          {path: 'edit/:organizationId', loadComponent: () =>
            import('./pages/organizations/organization-edit/organization-edit.component')
            .then(m => m.OrganizationEditComponent),
          },
        ]
      },
      {
        path: 'timeline',
        children: [
          { path: '', redirectTo: 'list', pathMatch: 'full' },
          {
            path: 'list',
            loadComponent: () =>
              import('./pages/timelines/timeline-list/timeline-list.component')
                .then(m => m.TimelineListComponent),
          },
          {
            path: 'edit/:timelineId',
            loadComponent: () =>
              import('./pages/timelines/timeline-edit/timeline-edit.component')
                .then(m => m.TimelineEditComponent),
          },
        ]
      },
      {
        path: 'moodboard',
        children: [
          { path: '', redirectTo: 'list', pathMatch: 'full' },
          {
            path: 'list',
            loadComponent: () =>
              import('./pages/moodboards/moodboard-list/moodboard-list.component')
                .then(m => m.MoodboardListComponent),
          },
          {
            path: 'edit/:moodboardId',
            loadComponent: () =>
              import('./pages/moodboards/moodboard-edit/moodboard-edit.component')
                .then(m => m.MoodboardEditComponent),
          },
        ]
      },
      {
        path: 'object', children: [
          {path: '', redirectTo: 'list', pathMatch: 'full'},
          {path: 'list', loadComponent: () =>
            import('./pages/objects/object-list/object-list.component')
              .then(m => m.ObjectListComponent),
          },
          {path: 'edit/:objectId', loadComponent: () =>
            import('./pages/objects/object-edit/object-edit.component')
              .then(m => m.ObjectEditComponent),
          },
        ]
      },
      {
        path: 'relations',
        loadComponent: () =>
          import('./pages/relations/relation-graph/relation-graph.component')
            .then(m => m.RelationGraphComponent),
      },
      {
        path: 'ui-field-config',
        children: [
          {
            path: 'edit',
            loadComponent: () =>
              import('./pages/ui-field-config/ui-field-config-editor/ui-field-config-editor.component')
                .then(m => m.UiFieldConfigEditorComponent),
          },
        ]
      },

      //Ironpaw specific routes
      {
        path: 'character-sheet',
        loadComponent: () =>
          import('./pages/ironpaw/irpw-character-sheet/irpw-character-sheet-list.component')
            .then(m => m.IrpwCharacterSheetListComponent),
      },
      {
        path: 'content-manager',
        loadComponent: () =>
          import('./pages/ironpaw/irpw-content-manager/irpw-content-manager.component')
            .then(m => m.IrpwContentManagerComponent),
      },
      {
        path: 'vocations',
        loadComponent: () =>
          import('./pages/ironpaw/irpw-vocations/irpw-vocations-list.component')
            .then(m => m.IrpwVocationsListComponent),
      }
    ]
  }

  ]}
];
