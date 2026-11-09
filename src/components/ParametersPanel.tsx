import { ActionForm } from "./ActionForm";
import { formatDate } from "./ui";
import { clearParameterAction, setParameterAction } from "@/app/actions";
import type { Parameter } from "@/lib/parameters";

/** Business values used by contract templates. Unset values stay visible as {name} in every document. */
export function ParametersPanel({ projectId, params, used }: { projectId: string; params: Parameter[]; used: string[] }) {
  const set = new Map(params.map((p) => [p.name, p]));
  const names = [...new Set([...used, ...params.map((p) => p.name)])].sort();
  return (
    <section className="card">
      <h2 className="mb-1 text-lg font-semibold">Project parameters</h2>
      <p className="mb-3 text-xs text-ink-3">
        Business values the templates need, such as {"{warranty_days}"} or {"{liability_cap}"}. Unset values stay visible in documents and block client-ready approval. Every value needs a source, and history is kept.
      </p>
      {names.length === 0 ? (
        <p className="text-sm text-ink-3">No template in use needs parameters.</p>
      ) : (
        <table className="mb-4 w-full text-sm">
          <tbody className="divide-y divide-line">
            {names.map((n) => {
              const p = set.get(n);
              return (
                <tr key={n}>
                  <td className="py-1.5 pr-2 font-mono text-xs">{`{${n}}`}</td>
                  <td className="py-1.5">
                    {p ? (
                      <>
                        <span className="font-medium">{p.value}</span>
                        <div className="text-[11px] text-ink-3">{p.source} / {formatDate(p.set_at)}{p.versions > 1 ? ` / ${p.versions} versions` : ""}</div>
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[11px] text-terra">Clear this value</summary>
                          <ActionForm action={clearParameterAction} submit="Clear" variant="ghost" className="mt-2 space-y-2">
                            <input type="hidden" name="project_id" value={projectId} />
                            <input type="hidden" name="name" value={n} />
                            <input name="reason" required className="field text-xs" placeholder="Why: e.g. set by mistake, not agreed" />
                          </ActionForm>
                        </details>
                      </>
                    ) : (
                      <span className="confirm text-xs">not set</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <ActionForm action={setParameterAction} submit="Set value" variant="ghost" resetOnOk>
        <input type="hidden" name="project_id" value={projectId} />
        <div className="grid gap-2 md:grid-cols-2">
          <input name="name" list={`params-${projectId}`} required className="field font-mono text-xs" placeholder="warranty_days" />
          <datalist id={`params-${projectId}`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
          <input name="value" required className="field" placeholder="Value, e.g. 60" />
        </div>
        <input name="source" required className="field" placeholder="Source: who agreed it, how, when" />
      </ActionForm>
    </section>
  );
}
