export function Landscape() {
  return (
    <svg
      className="landscape"
      viewBox="0 0 1200 370"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#b6e1db" />
          <stop offset=".75" stopColor="#ffeac2" />
        </linearGradient>
        <linearGradient id="fade">
          <stop stopColor="#edf6ed" />
          <stop offset=".35" stopColor="#edf6ed" stopOpacity=".89" />
          <stop offset=".65" stopColor="#edf6ed" stopOpacity="0" />
        </linearGradient>
        <g id="pine">
          <path
            fill="currentColor"
            d="M0 0l-10 29 5-2-11 24 9-3-13 25H20L7 48l9 3-11-24 5 2Z"
          />
          <path stroke="currentColor" strokeWidth="4" d="M0 67v14" />
        </g>
        <g id="car">
          <rect width="172" height="46" rx="6" fill="#133e41" />
          <rect width="168" height="41" rx="5" fill="#fff5dc" />
          <path fill="#ef7844" d="M0 29h168v5H0z" />
          <rect x="7" y="7" width="13" height="30" rx="2" fill="#d9dfd2" />
          {Array.from({ length: 8 }, (_, i) => (
            <rect
              key={i}
              x={26 + i * 17}
              y="9"
              rx="2"
              width="13"
              height="14"
              fill="#204952"
            />
          ))}
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0h1200v370H0z" />
      <circle cx="930" cy="113" r="69" fill="#ffac61" />
      <path
        fill="#fff9e6"
        opacity=".8"
        d="M654 77q11-13 38-11 33-33 62 0 37-1 44 11zm346 17q10-9 36-8 16-18 36 0 23 0 38 8z"
      />
      <path
        fill="#90bcb0"
        d="M315 243L580 98l27 11 42-17 117 70 58-24 40 16 128-46 32 5 116-63 60 17v303H315"
      />
      <path
        fill="#659c91"
        d="M344 277L717 127l27 15 19-4 120 61 142-63 22 3 153-55v286H344"
      />
      <path
        fill="#347a70"
        d="M549 280l143-90 48 13 76-26 118 63 266-113v243H549"
      />
      {Array.from({ length: 48 }, (_, i) => (
        <use
          key={i}
          href="#pine"
          color="#236458"
          transform={
            "translate(" +
            (525 + i * 15) +
            " " +
            (219 + Math.sin(i * 0.24) * 31 - i * 1.44) +
            ") scale(" +
            (0.38 + (i % 5) * 0.09) +
            ")"
          }
        />
      ))}
      <path fill="#124e49" d="M460 304l290-69 201 19 249-93v209H460" />
      <g transform="translate(659 220) rotate(-5)">
        <path
          d="M-40 58H620v170h-25V146a43 43 0 0 0-86 0v82h-24V146a43 43 0 0 0-86 0v82h-24V146a43 43 0 0 0-86 0v82h-24V146a43 43 0 0 0-86 0v82h-24V146a43 43 0 0 0-86 0v82H43V146a43 43 0 0 0-86 0"
          fill="#da9867"
        />
        <path stroke="#273f3d" strokeWidth="10" d="M-20 55h650" />
        <path stroke="#955d44" strokeWidth="6" d="M-20 70h650" />
        <use href="#car" x="218" />
        <use href="#car" x="391" />
        <path fill="#112f37" d="M3 41h211v8H28Z" />
        <path fill="#fff5dc" d="M2 38Q41-3 98 0h112q6 0 6 6v35H12Q0 41 2 38" />
        <path fill="#174350" d="M22 21Q51 1 87 3L66 22Zm64-13h118v15H74Z" />
        <path fill="#ef6935" d="M2 37l59-8h155v5H69L7 41Z" />
        {[101, 120, 139, 158, 177, 196].map((x) => (
          <path
            key={x}
            stroke="#fff5dc"
            strokeWidth="3"
            d={"M" + x + " 7v17"}
          />
        ))}
      </g>
      <path
        fill="#093d38"
        d="M0 316q400 43 630-49l178 103H0m880 0 320-121v121"
      />
      {[580, 622, 648, 1085, 1127, 1174, 1198].map((x, i) => (
        <use
          key={x}
          href="#pine"
          color="#093d38"
          transform={
            "translate(" +
            x +
            " " +
            (235 - i * 9) +
            ") scale(" +
            (1 + i * 0.15) +
            ")"
          }
        />
      ))}
      <path fill="url(#fade)" d="M0 0h1200v370H0z" />
      <path
        stroke="#204b47"
        strokeWidth="2"
        fill="none"
        d="M792 67q7-2 12 5 2-7 11-9m-54-11q8-1 11 5 2-6 10-7m55-12q5 0 8 4 2-5 9-6"
      />
    </svg>
  );
}
