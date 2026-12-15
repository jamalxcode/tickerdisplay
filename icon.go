package main

// Tickerbar's icons, drawn in code (standard library only) after the real bar on the desk:
// a slim black display with a blue screen — red LIVE tag and clock along the top, three price
// rows, and the red TOP NEWS block with a cyan headline along the bottom.
//   - app icon: full colour, any size (make-icon writes a macOS .iconset)
//   - menu bar icon: a one-colour outline of the same bar (a template image)

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
)

// canvas draws shapes on a 1024-unit square, supersampled for smooth edges.
type canvas struct {
	img   *image.RGBA
	scale float64 // pixels per unit
}

func newCanvas(px int, units float64) *canvas {
	return &canvas{img: image.NewRGBA(image.Rect(0, 0, px, px)), scale: float64(px) / units}
}

func blend(dst color.RGBA, src color.RGBA) color.RGBA {
	a := float64(src.A) / 255
	mix := func(d, s uint8) uint8 { return uint8(float64(s)*a + float64(d)*(1-a) + .5) }
	return color.RGBA{mix(dst.R, src.R), mix(dst.G, src.G), mix(dst.B, src.B), uint8(math.Min(255, float64(src.A)+float64(dst.A)*(1-a)))}
}

// rrect fills a rounded rectangle; fill may vary with the vertical position t (0 top … 1 bottom).
func (c *canvas) rrect(x0, y0, x1, y1, r float64, fill func(t float64) color.RGBA) {
	s := c.scale
	X0, Y0, X1, Y1 := int(x0*s), int(y0*s), int(math.Ceil(x1*s)), int(math.Ceil(y1*s))
	b := c.img.Bounds()
	for y := max(Y0, b.Min.Y); y < min(Y1, b.Max.Y); y++ {
		for x := max(X0, b.Min.X); x < min(X1, b.Max.X); x++ {
			ux, uy := (float64(x)+.5)/s, (float64(y)+.5)/s
			// distance outside the rounded corner
			dx := math.Max(math.Max(x0+r-ux, ux-(x1-r)), 0)
			dy := math.Max(math.Max(y0+r-uy, uy-(y1-r)), 0)
			if dx*dx+dy*dy > r*r {
				continue
			}
			col := fill((uy - y0) / (y1 - y0))
			c.img.SetRGBA(x, y, blend(c.img.RGBAAt(x, y), col))
		}
	}
}

func solid(col color.RGBA) func(float64) color.RGBA { return func(float64) color.RGBA { return col } }
func grad(a, b color.RGBA) func(float64) color.RGBA {
	return func(t float64) color.RGBA {
		l := func(p, q uint8) uint8 { return uint8(float64(p) + (float64(q)-float64(p))*t) }
		return color.RGBA{l(a.R, b.R), l(a.G, b.G), l(a.B, b.B), l(a.A, b.A)}
	}
}
func rgb(r, g, b uint8) color.RGBA { return color.RGBA{r, g, b, 255} }

// downsample averages n×n blocks (box filter) for anti-aliasing.
func downsample(src *image.RGBA, n int) *image.RGBA {
	w, h := src.Bounds().Dx()/n, src.Bounds().Dy()/n
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var r, g, b, a float64
			for j := 0; j < n; j++ {
				for i := 0; i < n; i++ {
					p := src.RGBAAt(x*n+i, y*n+j)
					fa := float64(p.A)
					r, g, b, a = r+float64(p.R)*fa, g+float64(p.G)*fa, b+float64(p.B)*fa, a+fa
				}
			}
			if a > 0 {
				dst.SetRGBA(x, y, color.RGBA{uint8(r / a), uint8(g / a), uint8(b / a), uint8(a / float64(n*n))})
			}
		}
	}
	return dst
}

// appIcon draws the full-colour icon at size×size pixels.
func appIcon(size int) image.Image {
	ss := 4
	if size >= 512 {
		ss = 2
	}
	c := newCanvas(size*ss, 1024)

	// background tile (macOS icon grid: 824 units, rounded) — warm grey like the sofa in the photo
	c.rrect(100, 100, 924, 924, 185, grad(rgb(0xee, 0xe8, 0xdf), rgb(0xcf, 0xc6, 0xb8)))
	// soft shadow under the device
	for i := 0; i < 6; i++ {
		f := float64(i)
		c.rrect(150-f*4, 600+f*3, 874+f*4, 650+f*5, 30, solid(color.RGBA{0, 0, 0, 14}))
	}
	// device: black bezel with a lighter lower edge, like the metal frame
	c.rrect(128, 372, 896, 632, 26, grad(rgb(0x26, 0x26, 0x29), rgb(0x12, 0x12, 0x14)))
	c.rrect(128, 612, 896, 632, 14, solid(rgb(0x3a, 0x3a, 0x3e)))
	// screen
	sx0, sy0, sx1, sy1 := 150.0, 392.0, 874.0, 600.0
	c.rrect(sx0, sy0, sx1, sy1, 6, grad(rgb(0x10, 0x2f, 0x5e), rgb(0x0a, 0x1f, 0x45)))
	W := sx1 - sx0
	// status line: LIVE tag, clock, BTC, clocks
	c.rrect(sx0+14, sy0+12, sx0+66, sy0+32, 4, solid(rgb(0xe5, 0x24, 0x3b)))
	c.rrect(sx0+80, sy0+13, sx0+178, sy0+31, 4, solid(rgb(0xe8, 0xed, 0xf4)))
	c.rrect(sx0+W*.42, sy0+14, sx0+W*.42+22, sy0+30, 3, solid(rgb(0xf5, 0xa5, 0x24)))
	c.rrect(sx0+W*.42+30, sy0+13, sx0+W*.42+130, sy0+31, 4, solid(rgb(0xff, 0xd8, 0x4d)))
	for i := 0; i < 3; i++ {
		x := sx0 + W*.70 + float64(i)*62
		c.rrect(x, sy0+15, x+48, sy0+29, 3, solid(rgb(0x8f, 0xb4, 0xe8)))
	}
	c.rrect(sx0, sy0+42, sx1, sy0+47, 0, solid(rgb(0x2f, 0x7b, 0xff)))
	// three price rows: label, coin dot, name, price, change
	rowCols := [][2]color.RGBA{{rgb(0x22, 0xc5, 0x5e), rgb(0xe5, 0x24, 0x3b)}, {rgb(0xe5, 0x24, 0x3b), rgb(0x22, 0xc5, 0x5e)}, {rgb(0x22, 0xc5, 0x5e), rgb(0x22, 0xc5, 0x5e)}}
	for r := 0; r < 3; r++ {
		y := sy0 + 56 + float64(r)*30
		c.rrect(sx0+10, y, sx0+64, y+20, 3, solid(rgb(0x1d, 0x3a, 0x6b)))
		for k := 0; k < 3; k++ {
			x := sx0 + 84 + float64(k)*212 + float64(r*26)
			if x+190 > sx1 {
				break
			}
			c.rrect(x, y+1, x+18, y+19, 9, solid(rgb(0xf5, 0xa5, 0x24)))
			c.rrect(x+26, y+4, x+86, y+16, 3, solid(rgb(0xe8, 0xed, 0xf4)))
			c.rrect(x+94, y+4, x+140, y+16, 3, solid(rowCols[r][k%2]))
			c.rrect(x+146, y+4, x+186, y+16, 3, solid(rowCols[r][(k+1)%2]))
		}
	}
	// news crawl: red TOP NEWS block, green region tag, cyan headline
	ny := sy0 + 152
	c.rrect(sx0, ny-6, sx1, ny-3, 0, solid(rgb(0x2f, 0x7b, 0xff)))
	c.rrect(sx0, ny, sx0+86, sy1, 0, solid(rgb(0xff, 0x4f, 0x7b)))
	c.rrect(sx0+20, ny+14, sx0+66, ny+22, 2, solid(rgb(0xff, 0xff, 0xff)))
	c.rrect(sx0+20, ny+28, sx0+66, ny+36, 2, solid(rgb(0xff, 0xff, 0xff)))
	c.rrect(sx0+100, ny+14, sx0+150, ny+34, 3, solid(rgb(0x00, 0xc9, 0xa7)))
	c.rrect(sx0+162, ny+12, sx1-30, ny+36, 5, solid(rgb(0x5f, 0xe1, 0xff)))
	return downsample(c.img, ss)
}

// menu bar template icon: the bar's outline with its status line, rows and news block.
const menuIconW, menuIconH = 30.0, 16.0

func menuBarIcon() []byte {
	const px = 2 // @2x
	ss := 6
	w, h := int(menuIconW*px), int(menuIconH*px)
	img := image.NewRGBA(image.Rect(0, 0, w*ss, h*ss))
	c := &canvas{img: img, scale: float64(px * ss)}
	ink := solid(color.RGBA{0, 0, 0, 255})
	clear := func(x0, y0, x1, y1, r float64) { // punch a hole (transparent)
		s := c.scale
		for y := int(y0 * s); y < int(y1*s); y++ {
			for x := int(x0 * s); x < int(x1*s); x++ {
				ux, uy := (float64(x)+.5)/s, (float64(y)+.5)/s
				dx := math.Max(math.Max(x0+r-ux, ux-(x1-r)), 0)
				dy := math.Max(math.Max(y0+r-uy, uy-(y1-r)), 0)
				if dx*dx+dy*dy <= r*r {
					img.SetRGBA(x, y, color.RGBA{})
				}
			}
		}
	}
	c.rrect(1, 2.5, 29, 13.5, 2.2, ink) // bezel
	clear(2.6, 4.1, 27.4, 11.9, 1)      // screen
	c.rrect(4, 5.3, 7, 6.5, .5, ink)    // LIVE tag
	c.rrect(8, 5.3, 13, 6.5, .5, ink)   // clock
	c.rrect(17, 5.3, 25.5, 6.5, .5, ink)
	c.rrect(4, 7.7, 25.5, 8.5, .4, ink)    // price row
	c.rrect(3.6, 9.4, 7.4, 11.2, .4, ink)  // TOP NEWS
	c.rrect(8.6, 9.9, 25.5, 10.8, .4, ink) // headline
	var buf bytes.Buffer
	png.Encode(&buf, downsample(img, ss))
	return buf.Bytes()
}

// makeIconset writes the PNGs iconutil turns into Tickerbar.icns.
func makeIconset(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for _, s := range []int{16, 32, 128, 256, 512} {
		for _, k := range []int{1, 2} {
			name := filepath.Join(dir, "icon_"+itoa(s)+"x"+itoa(s)+map[int]string{1: "", 2: "@2x"}[k]+".png")
			f, err := os.Create(name)
			if err != nil {
				return err
			}
			err = png.Encode(f, appIcon(s*k))
			f.Close()
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func itoa(n int) string { return string(appendInt(nil, n)) }
func appendInt(b []byte, n int) []byte {
	if n >= 10 {
		b = appendInt(b, n/10)
	}
	return append(b, byte('0'+n%10))
}
