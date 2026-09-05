# Biblioteca / HTML estático

[Read in English](./README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE) ![Grátis](https://img.shields.io/badge/pre%C3%A7o-gr%C3%A1tis-brightgreen)

Uma biblioteca pública com os dois lados, feita em HTML puro, JavaScript vanilla e Tailwind CSS v4: o acervo onde o leitor busca e reserva, e o balcão onde o bibliotecário empresta, recebe a devolução e baixa a multa. A disponibilidade nunca é um campo gravado — é a contagem de exemplares que não estão emprestados, então uma devolução muda o catálogo na hora. O prazo sai do perfil do leitor, a renovação é recusada enquanto houver alguém na fila de reserva, a multa é calculada no instante em que você olha, com a memória linha a linha, e o exemplar devolvido promove sozinho o próximo da fila. Sessenta obras, cento e quarenta e quatro exemplares, quarenta e cinco leitores e duzentos e vinte empréstimos vêm como dados de exemplo, guardados no `localStorage` — nada precisa de backend.

Prévia ao vivo: https://template.dev.br/preview/library-html/

## Telas incluídas

17 telas, cobrindo o acervo público e a área autenticada:

- Início: busca, novidades no acervo, mais emprestados, coleções em destaque, horário e unidades
- Acervo: busca por título, autor ou ISBN com filtros de assunto, idioma, ano e só disponíveis
- Obra: ficha, sinopse, assuntos, **cada exemplar com o seu tombo e situação**, botão de reservar e obras relacionadas
- Minha estante: empréstimos ativos com prazo e atraso, reservas na fila com a sua posição, histórico e multas em aberto
- Como funciona: prazos por perfil, regras de renovação, tabela de multa e FAQ em acordeão
- Login e Cadastro: telas de autenticação próprias
- Visão geral: empréstimos hoje, devoluções, atrasados, multa em aberto, gráfico de circulação por dia, obras mais emprestadas e atrasos críticos
- Circulação: três abas — **Emprestar** (leitor → exemplar, aplicando o prazo do perfil), **Devolver** (calcula a multa e promove a fila) e **Renovar** (recusa quando há reserva esperando)
- Acervo (admin): CRUD de obras — ISBN, título, autores, editora, ano, assuntos, idioma, valor de reposição
- Obra (admin): abas de ficha, exemplares (tombo, situação, baixa) e histórico de circulação
- Leitores: CRUD com perfil, situação, itens em mãos e débito
- Reservas: a fila por obra, posição, prazo de retirada e expiração
- Multas: em aberto, pagas e isentas, cada uma com a memória do cálculo e ação de baixa
- Relatórios: circulação por mês, por assunto e por perfil; atraso médio; acervo parado
- Configurações: perfil, biblioteca, regras (prazos, multa por dia, validade da reserva), tema e idioma
- Não encontrado: página 404

## O que faz disso uma biblioteca, e não um admin genérico

- **Obra × exemplar.** A obra (ISBN) é a ficha bibliográfica; o exemplar é o objeto físico, com número de tombo e situação própria — no acervo, emprestado, em manutenção, extraviado. A disponibilidade é derivada da contagem de exemplares livres, nunca de um campo gravado.
- **Prazo por perfil do leitor.** Aluno 7 dias / 2 renovações, professor 21 / 4, comunidade 14 / 1. O prazo e o limite de itens saem do perfil, e a tela mostra qual regra aplicou antes de você confirmar. O vencimento nunca cai num domingo.
- **Renovação bloqueada por reserva.** Se a obra tem fila, a renovação é recusada dizendo quantos leitores estão esperando.
- **Multa derivada.** `dias de atraso × valor/dia`, com teto no valor de reposição da obra e isenção para o perfil que a tiver. Calculada na hora, com a memória linha a linha; nunca gravada.
- **Fila de reservas com validade.** Quando um exemplar volta, a primeira reserva da fila vira "disponível para retirada" e vale N dias; expirada, passa automaticamente para o próximo e a anterior fica como não retirada.

## Stack

- Páginas HTML estáticas — um arquivo por tela, sem framework
- Tailwind CSS v4 compilado pelo Tailwind CLI em `assets/css/tailwind.css`
- JavaScript vanilla em `assets/js/`, carregado como script clássico — sem bundler em runtime
- Estado no `localStorage`, no mesmo formato dos stores das outras techs
- i18n no cliente a partir de `assets/i18n/*.json` (en, es, pt-BR)
- ApexCharts 3.49 via CDN
- Manifest e service worker para o PWA instalável

## Requisitos

- Node.js 18 ou mais novo
- npm

## Como rodar

```bash
npm install
npm run build
npm run dev
```

O `npm run build` compila o CSS; o `npm run dev` serve a pasta. Qualquer servidor estático funciona — as páginas não têm templating de build. Credenciais de demonstração:

- `bibliotecario@acervo.com` / `demo123`

Qualquer e-mail e senha não vazios entram; o par acima é a conta sugerida na tela de login e a dona dos dados de exemplo.

## Build de produção

```bash
npm run build
```

Recompila o `assets/css/tailwind.css`. Publique a pasta como está em qualquer host estático.

## Estrutura do projeto

```
.
├── *.html             um arquivo por tela
└── assets/
    ├── css/           app.css (fonte) e tailwind.css (compilado)
    ├── i18n/          en.json, es.json, pt-BR.json
    └── js/            data.js, query.js, lb.js, state.js, auth.js,
                       i18n.js, format.js, icons.js, bind.js, layout.js
```

O `data.js` é a semente determinística, o `query.js` guarda as regras de negócio
como funções puras, o `lb.js` é a store do domínio e o `layout.js` é a UI
compartilhada: os componentes, as três cascas e o laço de re-render. Cada página
declara um `window.renderPage()` e um `data-shell` no seu `<body>`.

## Tema e customização

O Tailwind CSS v4 é configurado em CSS, não em arquivo de configuração JavaScript. A folha de estilo importa o Tailwind, declara a variante dark e define os tokens dentro de `@theme`: a fonte Outfit, breakpoints extras e a rampa de cor da marca (`--color-brand-25` até `--color-brand-950`). Os tokens semânticos de superfície usam o prefixo `--tx-`. O dark mode é uma classe no elemento raiz, alternada em runtime e persistida. A cor e o ícone do assunto são dados, então acrescentar um assunto é mudança de dado, não de template. As regras de circulação — prazo, limite de itens, renovações, multa por dia, validade da reserva — moram nas Configurações, e todas as telas leem de lá.

## Internacionalização

O template vem com três idiomas: inglês, espanhol e português do Brasil. O idioma do navegador é detectado no primeiro acesso e o seletor do cabeçalho guarda a escolha. Os plurais seguem as regras CLDR do idioma ativo, via `Intl.PluralRules`, então as contagens saem certas nos três. Datas, moeda e contagem de dias são formatadas por idioma.

## O mesmo sistema em outras tecnologias

O mesmo sistema existe em cinco tecnologias, com as mesmas telas e a mesma identidade visual, e todas são gratuitas:

- React 19: https://github.com/danilo62x/library-react
- Vue 3.5: https://github.com/danilo62x/library-vue3
- Angular 19: https://github.com/danilo62x/library-angular
- Laravel 11 + Blade: https://github.com/danilo62x/library-laravel

O catálogo completo, de templates grátis e pagos, está em https://template.dev.br

## Apoie este projeto

Este template é gratuito e licenciado sob MIT. Se ele te poupou tempo, você pode apoiar o trabalho com uma doação em https://template.dev.br/doar?template=library-html

## Licença

[MIT](./LICENSE), copyright 2026 Danilo Quinelato.
