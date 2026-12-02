/**
 * EQUATIONS (TeX source). Rendered once on the server with KaTeX
 * (src/lib/tex.ts) and provided to client components through
 * <EquationsProvider>. Render with <Equation name="gbm" />.
 *
 * Add new keys here; they become available everywhere automatically.
 */
export const EQUATIONS = {
  // Chapter 02 plates
  bfs: String.raw`\mathcal{O}(V + E)`,
  bfsFrontier: String.raw`d(v) = d(u) + 1`,
  surface: String.raw`z = \sin x \cos y`,
  surfaceSaddle: String.raw`z = x^{2} - y^{2}`,
  surfaceGauss: String.raw`z = e^{-(x^{2}+y^{2})}`,
  surfaceRipple: String.raw`z = \frac{\sin r}{r}`,
  gravity: String.raw`F = G\,\frac{m_1 m_2}{r^{2}}`,
  knn: String.raw`\hat{y} = \operatorname{mode}\{\, y_i : x_i \in N_k(x) \,\}`,
  binomial: String.raw`P(k) = \binom{n}{k}\, p^{k} (1-p)^{\,n-k}`,
  normal: String.raw`\mathcal{N}(\mu, \sigma^{2})`,

  // Quant / Lazybull
  gbm: String.raw`dS_t = \mu S_t\,dt + \sigma S_t\,dW_t`,
  gbmSolution: String.raw`S_t = S_0\, e^{(\mu - \sigma^{2}/2)t + \sigma W_t}`,
  expectation: String.raw`\mathbb{E}[X] = \textstyle\sum_i x_i\, p_i`,

  // Ambient / floating mathematics (decorative fragments, opening & chapters)
  euler: String.raw`e^{i\pi} + 1 = 0`,
  gradient: String.raw`\nabla f(x, y)`,
  schrodinger: String.raw`i\hbar\,\frac{\partial \psi}{\partial t} = \hat{H}\psi`,
  maxwell: String.raw`\nabla \cdot \mathbf{E} = \frac{\rho}{\varepsilon_0}`,
  bayes: String.raw`P(A \mid B) = \frac{P(B \mid A)\,P(A)}{P(B)}`,
  sorting: String.raw`\mathcal{O}(n \log n)`,
  integral: String.raw`\int_{0}^{\infty} e^{-x^{2}}\,dx = \tfrac{\sqrt{\pi}}{2}`,
  matrix: String.raw`A\mathbf{x} = \lambda \mathbf{x}`,
  lorenz: String.raw`\dot{x} = \sigma (y - x)`,
  newton: String.raw`F = ma`,
  entropy: String.raw`H = -\textstyle\sum p \log p`,
} as const;

export type EquationKey = keyof typeof EQUATIONS;
