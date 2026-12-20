// Flashpoint mark, license and source link. Same file in every example app.
export function FlashpointMark() {
  return (
    <a className="fp-mark" href="https://flashpoint.ai" aria-label="Flashpoint AI home">
      <img src="/flashpoint-logo.png" alt="" width={182} height={232} />
    </a>
  );
}

export function Credits({ repo }: { repo: string }) {
  const url = `https://github.com/flashpoint-ai/${repo}`;
  return (
    <div className="credits">
      <a className="credits-brand" href="https://flashpoint.ai">
        <img src="/flashpoint-logo.png" alt="" width={182} height={232} />
        Flashpoint AI
      </a>
      <a href={`${url}/blob/main/LICENSE`}>MIT License</a>
      <a href={url}>GitHub</a>
    </div>
  );
}
