# Preencher por documentos (BI, cartão de seguro, guia médica)

Em **Nova factura** há um painel "Preencher por documentos": a recepção fotografa o BI, o cartão de seguro e a guia médica; a IA lê, a pessoa confere e o rascunho fica preenchido (cliente = seguradora, notas = doente e apólice, linhas = actos/medicamentos com os preços da guia). Evita copiar e colar e erros de digitação.

## O que faz e o que NÃO faz
- Só cria um **rascunho**. Nunca emite, nunca certifica, nunca envia. A emissão continua a ser o botão normal "Emitir".
- Enquanto o InvoiceFlow **não estiver certificado pela AGT** (ver `docs/AGT.md`), nada do que sai daqui tem valor fiscal: a factura fiscal oficial continua a ser emitida no programa certificado. Este módulo não copia números de validação, QR nem numeração de outros programas.
- A IA transcreve; não inventa. Campos ilegíveis ficam em branco e aparecem como avisos. Preço em falta fica a 0 e a linha é assinalada.
- Verifica que o nome no BI, no cartão e na guia coincide (sem acentos, tolera nomes do meio) e avisa se não coincidir ou se o cartão expirou.

## Privacidade (dados pessoais e de saúde)
- As fotografias são reduzidas no aparelho, enviadas por HTTPS, lidas em memória e **não são guardadas** nem registadas. O ecrã larga-as depois da leitura.
- O **número do BI e a data de nascimento não são pedidos à IA nem guardados**: o BI serve só para conferir o nome.
- Guarda-se apenas o que a factura precisa: nome do doente e número da apólice nas notas do rascunho. Os registos de auditoria e de uso não incluem dados lidos.
- O fornecedor de IA (Anthropic) processa as imagens para devolver o texto. Informar os utentes (Lei n.º 22/11, APD) e actualizar a política de privacidade antes de usar com dados reais; rever com um jurista.

## Configuração
- `ANTHROPIC_API_KEY` (já usada pelo assistente). Opcional: `ANTHROPIC_VISION_MODEL` (por omissão `claude-sonnet-5-5`; modelos mais fortes leem melhor letra manuscrita e fotografias más).
- Conta no limite mensal de IA do plano (1 leitura = 1 mensagem).
- Permissões: `ai:write` e `invoices:write`.

## Limites conhecidos
- Corpo máximo ~4 MB por pedido (a Vercel limita o corpo das funções): até 4 fotografias, reduzidas a 1600 px.
- Os acts/medicamentos entram como linhas livres com o preço da guia; não são ligados ao catálogo. Se quiseres ligar ao catálogo, usa a pesquisa por nome (próximo passo).
- Testar sempre com documentos reais (boa luz, sem cortes) antes de pôr em produção; a leitura de letra manuscrita pode falhar.

## Código
`apps/web/lib/intake/extract.ts` (schema, validação, comparação de nomes), `apps/web/app/api/intake/scan/route.ts` (endpoint), `apps/web/app/invoices/new/intake-panel.tsx` (ecrã), `tests/intake.test.ts`.
