# ORBITRIP — Operação, acesso e sincronização

Atualizado em 08/12/2026.

## Componentes

- Web/PWA estática: GitHub `cesarsbatista/orbitrip`, branch `main`.
- Cliente Supabase: `cloud.js`, carregado por `index.html`; `config.js` contém apenas URL e chave publicável, nunca chave privada.
- Banco/Auth: projeto `esusriurebspnmrwoabq`, São Paulo, Supabase Free.
- Tabelas com RLS: `public.trips`, `public.trip_members`, `public.trip_invites`.
- RPC de alteração: `public.orbitrip_save_trip`, exige permissão e versão esperada da viagem.
- SMTP: Brevo personalizado para entrega de códigos; segredos não devem estar no GitHub.

## Incidente de 08/12/2026

O Supabase retornou `INACTIVE`, impossibilitando consultas e autenticação. A restauração foi solicitada e terminou em `ACTIVE_HEALTHY`. Nenhuma nova instância ou banco foi criada. A viagem do Rio de Janeiro permaneceu na revisão 22 com 53 etapas e 7 despesas. Os testes em transações SQL utilizaram `ROLLBACK`, sem alterações permanentes nesses registros.

Em projetos Supabase Free, baixa atividade pode causar uma nova pausa automática. Consulte a documentação oficial:
https://supabase.com/docs/guides/platform/free-project-pausing

A aplicação não pode impedir essa política nem oferecer um servidor online quando o projeto está pausado. A restauração administrativa pode ser solicitada em:
https://supabase.com/dashboard/project/esusriurebspnmrwoabq

## Estratégia de dados

1. Ao salvar, o app grava um rascunho no navegador antes de contactar o servidor e armazena uma base da última versão sincronizada.
2. O Supabase aplica controle otimista por `revision`: gravação bem-sucedida incrementa a revisão.
3. Se houver revisão diferente, o cliente busca a versão atual e reconcilia alterações independentes por ID e campo, sem perder alterações concorrentes.
4. Se duas sessões alterarem o mesmo campo de maneira incompatível, o app não sobrescreve silenciosamente. Mantém os dados locais e disponibiliza recuperação em Conta. Cópias são geradas somente quando a conciliação segura não for possível.
5. Quando uma gravação é confirmada, o app remove o rascunho pendente e atualiza um cache por usuário para recuperação temporária sem rede.
6. Em reconexão ou ao retornar ao aplicativo, o cliente consulta novamente o Supabase e retoma o envio das alterações, respeitando as regras de acesso.
7. Falha de armazenamento local por falta de espaço deve ser informada claramente: o app não deve afirmar que um rascunho está protegido caso não tenha sido gravado.

O cache do navegador não é um backup garantido; o Safari/iOS pode apagar dados locais sob pressão de armazenamento ou ao remover o aplicativo. Faça exportações JSON periódicas.

## Verificação e recuperação

Se o login falhar:
- Consultar o status do Supabase (`ACTIVE_HEALTHY`); se estiver `INACTIVE`, usar a restauração oficial antes de alterar código.
- Confirmar internet no iPhone, e-mail autenticado, template OTP e envio pelo Brevo; nunca solicitar senha ou token do usuário no chat.
- Se o servidor estiver indisponível e existir cache de uma sessão válida anterior, a interface pode abrir com informações guardadas no dispositivo; uma primeira autenticação precisa de conexão.

Se houver sincronização pendente:
- Abrir **Conta e compartilhamento → Dados pendentes neste dispositivo**.
- Usar **Exportar cópia de segurança** antes de recarregar dados.
- Usar **Tentar sincronizar** ao restabelecer a conexão.
- Em divergência irreconciliável, escolher **Recuperar como cópia**, conferir ambos os roteiros e evitar excluir registros antes da conferência.
- Nunca executar o `supabase/schema.sql` no projeto existente: ele é um script de instalação inicial.

## Testes de regressão

Executar `node --test tests/sync.test.cjs`. O workflow `.github/workflows/verify.yml` também executa esses testes a cada alteração do branch `main`.

Testes reais de banco já executados e revertidos:
- Propriedade/RLS e `INSERT ... RETURNING`.
- Atualização por proprietário e editor via RPC.
- Visualizador com leitura autorizada e edição negada.
- Convite com código consumível e alteração de papel, em transação revertida.
- Rejeição de revisão antiga, sem modificar a viagem real.

Testes fora do alcance destas verificações: entrega de um novo OTP por e-mail ao usuário, login manual de duas pessoas simultâneas e inspeção visual/tátil no iPhone 16 Pro Max. Esses testes não devem ser apresentados como concluídos enquanto não forem executados em dispositivos reais.
