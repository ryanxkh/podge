import { DefaultSandbox, defineSandbox } from "eve/sandbox";

export const environment = DefaultSandbox.environment({
  idleTimeoutMs: 0,
  justBash: { autoInstall: false },
});
export default defineSandbox(() => environment.open());
