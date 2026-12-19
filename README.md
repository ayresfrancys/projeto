# Weigh-Up Management System — versão modular

Esta versão reorganiza os três arquivos originais do aplicativo por responsabilidade.
A interface continua em inglês. Foram mantidas as regras de cálculo, o fluxo de
trabalho e as chaves de armazenamento local. Não há necessidade de instalar
dependências JavaScript para executar o aplicativo.

## Como abrir

1. Extraia o ZIP mantendo as pastas `js/` e `css/`.
2. Abra a pasta `projeto-modular` no VS Code.
3. Use a extensão Live Server para abrir o `index.html`.

Alternativamente, se você tiver Python instalado, abra um terminal na pasta
`projeto-modular` e execute:

```bash
python -m http.server 8000
```

Em alguns sistemas o comando é `python3 -m http.server 8000`. Depois, abra
<http://localhost:8000> no navegador.

**Importante:** módulos ES nativos devem ser executados via HTTP (não abra o
`index.html` diretamente com duplo clique). O leitor/escritor Excel continua
usando SheetJS 0.18.5 via CDN, como na versão original; para Excel, é preciso
conexão à internet. CSV não depende do SheetJS.

## Organização dos módulos

```text
projeto-modular/
├── index.html              # estrutura HTML e três painéis
├── script.js               # ponto de entrada e inicialização
├── styles.css              # entrada do CSS (imports em ordem)
├── package.json            # modo ESM e comando de testes
├── js/
│   ├── core.js             # seletores, conversões e normalizações
│   ├── state.js            # estado compartilhado das planilhas
│   ├── cards.js            # itens, lotes e cálculos de sacos
│   ├── card-events.js      # eventos de edição e confirmação
│   ├── production.js       # sala, operador, datas, horários, pausas
│   ├── rack.js             # localização e picking
│   ├── catalogue.js        # catálogo, CSV/Excel e importação
│   ├── worksheets.js       # criação, troca, nomes e gestão de jobs
│   ├── navigation.js       # abas e indicadores
│   ├── storage.js          # gravação/restauração do localStorage
│   ├── excel-export.js     # exportação Excel
│   ├── stock.js            # estoque e alocação entre jobs
│   ├── requirements.js    # necessidade, faltas e edição de materiais
│   └── printing.js        # etiquetas e impressão
├── css/
│   ├── base.css
│   ├── print-labels.css
│   ├── catalogue.css
│   ├── product-table.css
│   ├── operations-desk.css
│   ├── lots-and-jobs.css
│   ├── worksheet-layout.css
│   ├── rack-locator.css
│   ├── print-remainders.css
│   ├── requirements.css
│   ├── job-dialog.css
│   ├── worksheet-status.css
│   ├── material-edit-dialog.css
│   └── job-sequence.css
└── tests/
    └── modules.test.js    # testes básicos da lógica e inicialização
```

### Dicas para manutenção

- Para mudar o layout, encontre o módulo CSS da seção correspondente.
  A ordem dos imports em `styles.css` foi mantida para conservar as regras
  de precedência e as adaptações desktop/mobile/impressão.
- Para mudar um cálculo, consulte `core.js` ou `cards.js`.
- Para mudar o fluxo de produção, consulte `production.js` ou `worksheets.js`.
- Para editar o processo de alocação ou falta de material, consulte `stock.js`
  e `requirements.js`.
- Os módulos exportam funções e importam suas dependências explicitamente.
  Alguns módulos operacionais têm dependências mútuas entre funções; para
  evitar problemas na inicialização, o registro de eventos ocorre em
  `script.js` após o carregamento de todos os módulos.
- Os antigos atributos HTML `onclick`/`oninput`/`onchange` foram trocados
  por listeners nos módulos; não é necessário colocar funções em `window`.

## Dados anteriores

As chaves originais `bag-calculator-worksheets-v3` e
`bag-calculator-rack-locations-v1` e seus formatos foram preservados.
O armazenamento é local ao navegador e à origem da página (protocolo,
host e porta). Se você abrir a nova versão em outra origem, por exemplo
de `file://` para `http://localhost:8000`, o navegador poderá não mostrar
os dados anteriores automaticamente. Antes de migrar, exporte seus dados
e mantenha os arquivos originais como backup.

## Verificação

Com Node.js 22 ou superior, rode na pasta do projeto:

```bash
npm test
```

Não é necessária a instalação de pacotes para esses testes. Os testes usam
um DOM simulado e verificam a inicialização, quantidades, sacos, lotes,
importação CSV, jobs, estoque compartilhado, horários e persistência.
A validação em um navegador real, incluindo aparência responsiva e
impressão física, não foi executada neste ambiente. Teste o fluxo completo
no seu navegador antes de substituir a versão em uso.
