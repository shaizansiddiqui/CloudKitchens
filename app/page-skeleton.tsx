import type { ReactNode } from "react";

function Block({ size = "text" }: { size?: "text" | "short" | "heading" | "control" | "photo" | "row" }) {
  return <div className={`skeleton-block skeleton-block-${size}`} />;
}

function SkeletonPage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <>
      <p className="visually-hidden" role="status">Loading page…</p>
      <main className={`page-skeleton ${className}`} aria-busy="true">
        <div aria-hidden="true">{children}</div>
      </main>
    </>
  );
}

function Heading() {
  return <div className="marketplace-heading skeleton-stack"><Block size="heading" /><Block /></div>;
}

function Cards({ photos = false }: { photos?: boolean }) {
  return (
    <div className="skeleton-grid">
      {[1, 2, 3].map(item => <div className="card skeleton-stack" key={item}>
        {photos && <Block size="photo" />}
        <Block size="short" />
        <Block />
        <Block size="control" />
      </div>)}
    </div>
  );
}

export function HomeSkeleton() {
  return (
    <SkeletonPage className="skeleton-home">
      <div className="campus-hero">
        <div className="campus-container campus-hero-layout">
          <div className="skeleton-home-copy skeleton-stack"><Block size="short" /><Block size="heading" /><Block /></div>
          <div className="skeleton-home-search"><Block size="control" /><Block size="control" /><Block size="control" /></div>
          <div className="campus-choices">
            {[1, 2].map(item => <div className="card skeleton-stack" key={item}>
              <Block size="short" /><Block /><Block size="control" />
            </div>)}
          </div>
        </div>
      </div>
      <div className="campus-container skeleton-home-body"><Block size="heading" /><Cards photos /></div>
    </SkeletonPage>
  );
}

export function ListingSkeleton() {
  return <SkeletonPage><Heading /><Cards photos /></SkeletonPage>;
}

export function DetailSkeleton() {
  return (
    <SkeletonPage>
      <div className="skeleton-detail">
        <div className="card skeleton-stack"><Block size="photo" /><Block size="heading" /><Block /><Block /></div>
        <div className="card skeleton-stack"><Block size="short" /><Block size="row" /><Block size="control" /></div>
      </div>
    </SkeletonPage>
  );
}

export function FormSkeleton() {
  return (
    <SkeletonPage className="narrow-page">
      <Heading />
      <div className="card skeleton-stack skeleton-panel">
        <Block size="short" /><Block size="row" /><Block size="row" /><Block size="control" />
      </div>
    </SkeletonPage>
  );
}

export function AccountSkeleton() {
  return (
    <SkeletonPage className="skeleton-account">
      <div className="card skeleton-account-layout">
        <div className="skeleton-stack skeleton-account-story"><Block size="heading" /><Block size="photo" /></div>
        <div className="skeleton-stack"><Block size="heading" /><Block /><Block size="row" /><Block size="row" /><Block size="control" /></div>
      </div>
    </SkeletonPage>
  );
}

export function WorkspaceSkeleton() {
  return (
    <SkeletonPage>
      <Heading />
      <div className="skeleton-workspace skeleton-panel">
        <div className="card skeleton-stack"><Block size="row" /><Block size="row" /><Block size="row" /></div>
        <div className="card skeleton-stack"><Block size="heading" /><Block size="row" /><Block size="row" /><Block size="row" /></div>
      </div>
    </SkeletonPage>
  );
}

export function ArticleSkeleton() {
  return (
    <SkeletonPage className="guide-page">
      <Heading />
      <div className="skeleton-stack skeleton-panel"><Block /><Block /><Block size="short" /><Block /><Block size="short" /></div>
    </SkeletonPage>
  );
}
