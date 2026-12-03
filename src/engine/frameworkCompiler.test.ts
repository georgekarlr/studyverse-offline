import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAME_FRAMEWORKS,
  buildSandboxSrcDoc,
  generateModuleStarterCode,
  getFrameworkInfo,
  transpileJsx,
} from './frameworkCompiler';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';

test('GAME_FRAMEWORKS defines all four offline web frameworks', () => {
  assert.deepEqual(
    GAME_FRAMEWORKS.map((f) => f.id),
    ['vanilla', 'react', 'canvas2d', 'web_components']
  );
  assert.equal(getFrameworkInfo('react').name, 'React 19 (JSX + Hooks)');
  assert.equal(getFrameworkInfo('canvas2d').name, 'HTML5 Canvas 2D');
  assert.equal(getFrameworkInfo('web_components').name, 'Web Components (Shadow DOM)');
});

test('transpileJsx compiles elements, fragments, props, nested maps, and ignores comparisons/strings', () => {
  const input = `
    function Demo({ items, limit }) {
      const check = a < b && limit < 10;
      const str = "<div>not jsx</div>";
      const tmpl = \`<span>\${items.length}</span>\`;
      return (
        <>
          <div className="box" data-count={items.length} {...extraProps}>
            {/* ignored comment */}
            <h1 onClick={() => onPick(1)}>Title</h1>
            {items.map((x, idx) => (
              <button key={x.id} disabled={idx < 0}>{idx + 1}. {x.label}</button>
            ))}
          </div>
        </>
      );
    }
  `;

  const output = transpileJsx(input);

  // Comparisons and strings remain untouched
  assert.ok(output.includes('a < b && limit < 10'));
  assert.ok(output.includes('"<div>not jsx</div>"'));
  assert.ok(output.includes('`<span>${items.length}</span>`'));

  // JSX turns into valid JavaScript syntax that executes cleanly
  const mockCreateElement = (type: unknown, props: unknown, ...children: unknown[]) => ({
    type,
    props,
    children,
  });
  const Fragment = Symbol('Fragment');

  const compiledFn = new Function(
    'React',
    'a',
    'b',
    'extraProps',
    'onPick',
    `${output}\nreturn Demo;`
  ) as (
    reactObj: { createElement: typeof mockCreateElement; Fragment: symbol },
    a: number,
    b: number,
    extra: Record<string, unknown>,
    onPick: (n: number) => void
  ) => (props: { items: Array<{ id: string; label: string }>; limit: number }) => unknown;

  const Demo = compiledFn(
    { createElement: mockCreateElement, Fragment },
    1,
    5,
    { role: 'region' },
    () => undefined
  );

  const tree = Demo({
    items: [{ id: 'a', label: 'Alpha' }],
    limit: 3,
  }) as {
    type: symbol;
    children: Array<{ type: string; props: Record<string, unknown>; children: unknown[] }>;
  };

  assert.equal(tree.type, Fragment);
  const divNode = tree.children[0];
  assert.equal(divNode.type, 'div');
  assert.equal(divNode.props.className, 'box');
  assert.equal(divNode.props.role, 'region');
  assert.equal((divNode.children[0] as { type: string }).type, 'h1');
});

test('generateModuleStarterCode & buildSandboxSrcDoc support all 4 frameworks x all 8 single item types 100% offline', () => {
  for (const fw of GAME_FRAMEWORKS) {
    for (const sampleItem of CANONICAL_SEED_FIXTURE.items) {
      const publicPayload = {
        item_type: sampleItem.item_type,
        content: sampleItem.content,
      };
      const starter = generateModuleStarterCode(fw.id, [sampleItem.item_type]);
      assert.ok(
        starter.includes(`Supported Study Item Type: ${sampleItem.item_type}`),
        `Missing single-type header for ${fw.id} + ${sampleItem.item_type}`
      );

      const html = buildSandboxSrcDoc(fw.id, starter, publicPayload, 'tok_test_123');
      assert.ok(html.includes('STUDYVERSE_SUBMIT'));
      assert.ok(html.includes('STUDYVERSE_ERROR'));
      assert.equal(/<script\s+[^>]*src\s*=/i.test(html), false, `External script tag found in ${fw.id} sandbox`);
      assert.equal(/<link\s+[^>]*href\s*=/i.test(html), false, `External link tag found in ${fw.id} sandbox`);
      assert.equal(html.includes('answer_key'), false, `answer_key leaked in ${fw.id} sandbox`);

      if (fw.id === 'react') {
        assert.ok(html.includes('window.ReactDOM'));
        assert.ok(html.includes('React.createElement'));
        // Verify React JSX was compiled cleanly into React.createElement
        assert.equal(html.includes('style={{ display:'), false);
      } else if (fw.id === 'canvas2d') {
        assert.ok(html.includes('requestAnimationFrame'));
        assert.ok(html.includes("getContext('2d')"));
      } else if (fw.id === 'web_components') {
        assert.ok(html.includes('customElements.define'));
        assert.ok(html.includes('attachShadow'));
      }
    }
  }
});
