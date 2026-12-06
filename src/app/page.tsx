export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-slate-100">
      <section className="mx-auto max-w-4xl">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">
          Fundação
        </p>
        <h1 className="text-4xl font-bold sm:text-6xl">Job Agent AI</h1>
        <p className="mt-5 max-w-2xl text-lg text-slate-300">
          Agente inteligente de recrutamento reverso preparado para operação na nuvem.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {["Next.js + vinext", "Supabase Auth", "Inngest"].map((item) => (
            <div key={item} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <span className="text-sm text-slate-200">{item}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
