import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

const threshold = 300;

export function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  const lastContainer = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target === document || target === window) {
        if (window.scrollY > threshold) {
          lastContainer.current = null;
          setVisible(true);
        } else if (!lastContainer.current || lastContainer.current.scrollTop <= threshold) {
          lastContainer.current = null;
          setVisible(false);
        }
        return;
      }

      if (!(target instanceof HTMLElement)) return;
      const overflowY = getComputedStyle(target).overflowY;
      const isScrollable = (overflowY === 'auto' || overflowY === 'scroll')
        && target.scrollHeight - target.clientHeight > 40;
      if (isScrollable && target.scrollTop > threshold) {
        lastContainer.current = target;
        setVisible(true);
      } else if (target === lastContainer.current && target.scrollTop <= threshold) {
        lastContainer.current = null;
        setVisible(window.scrollY > threshold);
      }
    };

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  if (!visible) return null;

  function scrollUp() {
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const container = lastContainer.current;
    if (container?.isConnected && container.scrollTop > 0) container.scrollTo({ top: 0, behavior });
    window.scrollTo({ top: 0, behavior });
  }

  return <button className="scroll-to-top" type="button" onClick={scrollUp} aria-label="Scroll to top" title="Back to top">
    <ArrowUp size={19} aria-hidden="true"/>
  </button>;
}
