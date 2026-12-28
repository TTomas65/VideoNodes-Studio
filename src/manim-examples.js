// Built-in blocks. Block code is the body of construct(); names and the sample
// texts of the captions are UI copy.
import { bulletsCode, lowerCode, textBoxCode, titleCode } from './manim-captions';

const block = (key, group, name, duration, code) => ({ key, group, name, duration, code: code.trim() + '\n' });
// A caption is built from the text typed by the user, or from its sample text in the UI language.
const caption = (key, name, duration, text, build) => ({ key, group: 'text', name, duration, text, build });

export const manimTemplates = [
  block('function', 'graph', 'Függvénygrafikon', 5, `
axes = Axes(x_range=[-4, 4, 1], y_range=[-2, 6, 1], x_length=10, y_length=6)
graph = axes.plot(lambda x: x**2, x_range=[-2.4, 2.4], color=BLUE, stroke_width=6)
label = MathTex(r"f(x) = x^2", color=BLUE).to_corner(UR)
self.play(Create(axes), run_time=1.2)
self.play(Create(graph), Write(label), run_time=1.8)
self.wait(2)
`),
  block('surface', 'space', 'Térbeli felület', 7, `
self.set_camera_orientation(phi=65 * DEGREES, theta=-45 * DEGREES)
axes = ThreeDAxes(x_range=[-4, 4], y_range=[-4, 4], z_range=[-2, 2])
surface = Surface(
    lambda u, v: axes.c2p(u, v, np.sin(u) * np.cos(v)),
    u_range=[-3, 3], v_range=[-3, 3], resolution=(30, 30), fill_opacity=0.9,
)
self.add(axes)
self.play(Create(surface), run_time=2)
self.begin_ambient_camera_rotation(rate=0.4)
self.wait(5)
`),
  block('formula', 'math', 'Képlet kiírása', 4, `
formula = MathTex(r"\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}").scale(1.6)
self.play(Write(formula), run_time=2.5)
self.wait(1.5)
`),
  block('derivation', 'math', 'Képletlevezetés', 6.8, `
steps = [
    MathTex(r"x^2 + 6x + 5 = 0"),
    MathTex(r"(x+3)^2 - 4 = 0"),
    MathTex(r"(x+3)^2 = 4"),
    MathTex(r"x = -3 \\pm 2"),
]
current = steps[0].scale(1.5)
self.play(Write(current))
for step in steps[1:]:
    self.play(TransformMatchingShapes(current, step.scale(1.5)), run_time=1)
    current = step
    self.wait(0.6)
self.wait(1)
`),
  caption('title', 'Címfelirat', 4, 'Matematika mozgásban', titleCode),
  caption('textbox', 'Szövegmező', 4.2, 'Ide írhatod a magyarázó szöveget.\nTöbb sorban is megadhatod.', textBoxCode),
  caption('bullets', 'Felsorolások', 6.8, '1. Értelmezési tartomány\n2. Zérushelyek\n3. Szélsőértékek\n4. Grafikon', bulletsCode),
  caption('lower', 'Alsó sávos felirat', 5.3, 'A parabola csúcsa az origóban van', lowerCode),
  block('highlight', 'shape', 'Kiemelő keret', 3, `
box = SurroundingRectangle(Rectangle(width=4, height=1.4), color=YELLOW, corner_radius=0.15)
self.play(Create(box))
self.play(Indicate(box, scale_factor=1.15))
self.wait(1)
`),
  block('circle', 'shape', 'Egységkör és szinusz', 7, `
circle = Circle(radius=1.5).shift(4 * LEFT)
axes = Axes(x_range=[0, TAU, PI / 2], y_range=[-1, 1, 1], x_length=7, y_length=3).shift(2 * RIGHT)
t = ValueTracker(0.001)
point = lambda: circle.get_center() + 1.5 * np.array([np.cos(t.get_value()), np.sin(t.get_value()), 0])
dot = always_redraw(lambda: Dot(point(), color=YELLOW))
radius = always_redraw(lambda: Line(circle.get_center(), point(), color=YELLOW))
wave = always_redraw(lambda: axes.plot(np.sin, x_range=[0, t.get_value()], color=YELLOW))
self.play(Create(circle), Create(axes))
self.add(radius, dot, wave)
self.play(t.animate.set_value(TAU), run_time=5, rate_func=linear)
self.wait(1)
`),
];

export function exampleBlock(key, translate, extra = {}) {
  const template = manimTemplates.find((item) => item.key === key);
  const code = template.build ? template.build(translate(template.text)) : template.code;
  return { name: translate(template.name), code, duration: template.duration, ...extra };
}
