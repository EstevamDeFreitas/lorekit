# LorekitFrontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 19.2.3.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Karma](https://karma-runner.github.io) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Prévia offline de História

Com as dependências já instaladas, execute `npm run preview:story` em `lorekit-frontend` e abra http://localhost:4402/. O servidor local acompanha alterações no código. Use o modo de dispositivo do navegador para conferir o layout de celular.

A prévia inicia a tela de História com duas cenas e locutores fictícios. Escolha a cena e o locutor, escreva no chat e clique em **Simular fala**. Com o campo vazio, o botão insere uma frase de exemplo. **Alerta** testa o aviso flutuante e o histórico do sino. **Reconectar** simula uma tentativa de conexão e volta ao modo de consulta.

A prévia não inicia os serviços de autenticação, banco ou sincronização. As falas ficam na memória até recarregar a página. Ações que exigem servidor, como enviar mensagens reais, permanecem indisponíveis.
