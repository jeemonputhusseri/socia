import { Component, type ReactNode } from 'react';
import { noteProblem } from '../problems';
import { Button, Card } from '../ui';

/** Shown in place of a blank page when a part of Socia fails. */
export class Oops extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });

  componentDidCatch(error: Error) {
    noteProblem('Socia', error.message);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto max-w-md p-4 pt-16">
        <Card>
          <h1 className="m-0 text-base font-semibold">Socia stopped for a moment</h1>
          <p className="m-0 text-sm text-muted">Your saved posts are safe. Open it again to go on.</p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            Open it again
          </Button>
        </Card>
      </main>
    );
  }
}
