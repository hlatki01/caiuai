/** Aceite da política e dos termos, sempre desmarcado de início. O servidor recusa o pedido sem ele. */
export function Aceite({ aceito, setAceito }: { aceito: boolean; setAceito: (v: boolean) => void }) {
  const link = "font-medium text-blue-700 underline dark:text-blue-300";
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="checkbox" required checked={aceito} onChange={e => setAceito(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-blue-700" />
      <span>Li e aceito a <a href="/privacidade" target="_blank" className={link}>política de privacidade</a> e os <a href="/termos" target="_blank" className={link}>termos de uso</a>.</span>
    </label>
  );
}
