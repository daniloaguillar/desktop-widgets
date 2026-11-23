# Widgets

Widgets para a área de trabalho do Windows que **não somem** com Win+D, Win+M ou "Mostrar área de trabalho".

**Widgets:** Relógio · Clima (Open-Meteo) · Agenda (Google Agenda via iCal + Tarefas do Google) · Próxima reunião · Calendário · Música (o que está tocando no Windows) · Atalhos (ícones Phosphor e ícones dos sites) · Sistema (CPU, memória, GPU, rede, discos, bateria).

## Instalar

Baixe o `Widgets-Setup-x.y.z.exe` da aba **Releases** e execute.

- Instala só para o seu usuário (não pede administrador) em `%LOCALAPPDATA%\Programs\Widgets`.
- Cria atalhos na **área de trabalho** e no **menu Iniciar**.
- Já vem configurado para **iniciar com o Windows** (dá para desligar em Configurações → Geral).
- O instalador não é assinado digitalmente: o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações → Executar assim mesmo**.

Suas configurações ficam em `%APPDATA%\widgets` e são mantidas ao atualizar ou reinstalar.

### Atualizações

O app procura versões novas nas Releases deste repositório 30 s depois de abrir e a cada 4 horas. Quando encontra, baixa, avisa por notificação e se reinstala sozinho (fecha e abre de novo). Dá para desligar a instalação automática em Configurações → Geral → Atualizações.

Como o repositório é privado, o app usa a conta do GitHub conectada no computador (`gh auth login`) para ler as releases. Se o repositório for público, não precisa.

Para publicar uma versão nova: aumente `version` no `package.json`, faça commit/push e rode `npm run release -- "o que mudou"`.

## Usar

- **Bandeja** (perto do relógio do Windows): clique para abrir as **Configurações**.
- **Botão direito** num widget: opções, visual, mover, ocultar.
- **Ctrl+Alt+W**: acessar a área de trabalho por trás dos widgets (ficam transparentes e o clique atravessa, ou somem — você escolhe).
- **Mover widgets**: aparece uma grade e uma barra com **Concluir**, **Desfazer** e **Salvar organização**.
  - Arrastar move; as bordas direita/inferior redimensionam; tudo encaixa na grade (modo preciso).
  - Setas movem 1 célula · Shift+setas redimensionam · Alt+setas movem 1 px.
- **Organizações salvas**: guarde e aplique disposições de widgets (Configurações → Geral ou bandeja).
- **Vários monitores**: cada arranjo guarda as próprias posições. Ao desligar um monitor, os widgets dele ficam escondidos até ele voltar.
- **Meus temas**: salve o visual atual com um nome (Configurações → Aparência).

## Desenvolver

```powershell
npm install
npm start          # roda em modo de desenvolvimento
npm run dist       # gera o instalador em dist\
npm run icon       # regera build\icon.png e build\icon.ico
```

Rodar o app de novo com ele aberto abre as configurações (`--settings=widgets`, `--settings=general`…).

### Estrutura

| Pasta/arquivo | O que é |
|---|---|
| `src/main.js` | Processo principal: janelas, configurações, bandeja, monitores, organizações |
| `src/desktop-pin.js` | Mantém os widgets presos à área de trabalho (Win+D) |
| `src/snap.js`, `overlay/` | Grade de encaixe e medidas ao mover/redimensionar |
| `src/*.ps1` | Leitura de mídia, GPU/rede e abas do Explorador (PowerShell) |
| `widgets/<id>/` | Cada widget (HTML + JS). `widgets/shared.*` e `theme.js` são comuns |
| `settings/` | Tela de configurações |
| `editbar/` | Barra flutuante do modo de edição |
| `widgets.config.json` | Lista de widgets, tamanhos e opções (as opções aparecem sozinhas nas configurações) |

### Como os widgets ficam fixos

1. Cada widget pertence (owner) à janela da área de trabalho (`Progman`), então o Windows não o minimiza.
2. No dia a dia, o widget fica no fundo, atrás dos seus programas.
3. Um vigia confere a janela em primeiro plano. Quando a área de trabalho vem para a frente (Win+D), os widgets sobem junto; ao voltar para um programa, descem. Barra de tarefas, bandeja e menus do sistema não contam como "programa".
4. Se o Explorer reiniciar, os widgets são presos de novo sozinhos.

### Criar um widget novo

1. Crie `widgets/<id>/index.html` e `widgets/<id>/widget.js` (use `widgets/clock` como modelo). Carregue `../theme.js` e `../shared.js` antes do seu script.
2. Registre em `widgets.config.json` com `id`, `name`, `width`, `height`, `minWidth`, `minHeight` e `options` (`toggle`, `segmented`, `range`, `text`).
3. Na bandeja, clique em **Recarregar widgets**.

```js
onWidgetConfig((cfg) => {
  // cfg.options -> valores das opções do widget
  // cfg.theme   -> tema já aplicado como variáveis CSS (--text, --accent, --muted...)
});
```

API em `window.widget`: `getStats()`, `getWeather()`, `getEvents(dias)`, `getEventsRange(de, até)`, `getTasks()`, `getMedia()`, `getShortcuts()`, `getIcons(nomes, peso)`, `getData(chave)`, `setData(chave, valor)`, `openSettings(secao)`.

Os layouts respondem ao tamanho com container queries (`@container w (...)`).

### Log

Erros e eventos de inicialização ficam em `%APPDATA%\widgets\widgets.log`.
