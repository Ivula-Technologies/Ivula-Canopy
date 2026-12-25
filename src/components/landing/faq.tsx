import { Reveal } from './motion'

const questions = [
  {
    question: 'Who is Ivula Canopy for?',
    answer:
      'Ivula Canopy is built for growing nonprofits, churches, youth programs, volunteer groups, and community organizations that need one reliable place to manage people and programs.',
  },
  {
    question: 'What can we manage with Ivula Canopy?',
    answer:
      'Your team can organize people and volunteers, schedule volunteer shifts, create teams and events, record attendance, check children in and out safely, keep donor records with receipts, share announcements, and produce reports and CSV exports for leadership and planning.',
  },
  {
    question: 'Do we need technical staff to get started?',
    answer:
      'No. Canopy is designed for lean teams, part-time administrators, and volunteer coordinators. One click sets up this Sunday with greeters, ushers, nursery, kids check-in, parking and coffee shifts, and you change whatever doesn\'t fit.',
  },
  {
    question: 'What happens when a volunteer can\'t make it?',
    answer:
      'They cancel from the link in their confirmation email and Canopy tells you. For shifts in the next two weeks, Canopy also emails people who have served before (the regulars for that role first), and the first one to tap "I can take it" gets the spot. You get an email when it is covered. You can ask for cover yourself from the event page too, and volunteers can turn these emails off with one click.',
  },
  {
    question: 'Will you help us set up?',
    answer:
      'Yes, at no charge. Send us your volunteer list as a spreadsheet and we import it and build your first volunteer schedule with you.',
  },
  {
    question: 'Is there a phone app?',
    answer:
      'Yes. Open Canopy on your phone and add it to your home screen. It opens full screen like any other app on iPhone and Android, with nothing to download from an app store.',
  },
  {
    question: 'Can we try Canopy before committing?',
    answer: 'Yes. Start with a 14-day free trial. No credit card is required. After that, plans start at $29 a month.',
  },
]

export function LandingFaq() {
  return (
    <section id="faq" className="bg-white px-6 py-20">
      <div className="mx-auto max-w-4xl">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-canopy-700">Questions, answered</p>
          <h2 className="mt-3 text-4xl font-bold text-gray-900">Software should make your work feel lighter</h2>
          <p className="mt-4 text-lg text-gray-600">Here is what to expect when you bring your everyday operations into Canopy.</p>
        </Reveal>
        <Reveal delay={0.1} className="mt-10 divide-y divide-canopy-100 rounded-2xl border border-canopy-100 bg-canopy-50/50 px-6">
          {questions.map((item) => (
            <details key={item.question} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-semibold text-gray-900">
                {item.question}
                <span className="text-2xl font-normal text-canopy-700 transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="max-w-3xl pt-3 leading-7 text-gray-600">{item.answer}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  )
}
