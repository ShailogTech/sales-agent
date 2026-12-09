"""Lead-quality gates in Search and Profile.

Proves the behaviours this change shipped:
  1. deal/coupon SERP titles (coupons, promo, deals, offers, voucher,
     discount, cashback) are rejected as company names — "IndiGo Coupons,
     Promo code, Offers & Deals" must never become a lead's company name;
  2. Google-Maps NO-website listings pass the SAME AI fit funnel as the
     with-website ones before they become leads — AI fit → created (score 95,
     'Search · Google Maps · <query>'), AI says no → skipped, AI unclear →
     skipped, AI unavailable → keyless demo pass-through as before;
  3. a lead whose site blocked the audit (analysis.blocked — robots.txt or
     HTTP 403/429/503) ends the cycle HELD unprofiled (never an audited lead
     with no summary), while the Copywright blocked exclusion still matches
     it and the reprofile logic is untouched (the profiled=False pool
     re-picks it next cycle).

The AI mocks follow the house patterns: core.maps_funnel.llm_available /
llm_complete for the Maps fit funnel (test_maps_funnel), core.pipeline.*
patches for the cycle (test_pipeline_icp / test_data_quality).
"""

from unittest import mock

from django.test import SimpleTestCase

from core.models import AppSettings, EmailDraft, Lead
from core.pipeline import reprofile_candidates, run_pipeline
from core.scraper import _plausible_company_name
from core.tests.base import TenantTestCase


def no_site_audit(name, website, prefer_country=''):
    """analyze_website stand-in, no-website shape (the real one returns
    exactly this for website='')."""
    return {'has_website': False, 'score': 95, 'contact_email': '',
            'contact_phone': '', 'findings': [{
                'area': 'Web presence', 'severity': 'high', 'weight': 50,
                'issue': f'{name} has no website at all.',
                'recommendation': 'Pitch an end-to-end website.'}],
            'analysis': {}, 'state': '', 'country': ''}


def ok_audit(name, website, prefer_country=''):
    """analyze_website stand-in, healthy site."""
    return {'has_website': True, 'score': 88, 'contact_email': 'info@smiledental.in',
            'contact_phone': '', 'findings': [],
            'analysis': {'text_excerpt': 'Family dental clinic in Pune.'},
            'state': '', 'country': ''}


def blocked_audit(name, website, prefer_country=''):
    """analyze_website stand-in, bot-blocked shape (scraper.analyze_website):
    blocked=True, NO text excerpt, score 40."""
    return {'has_website': True, 'score': 40, 'contact_email': '',
            'contact_phone': '',
            'findings': [{'area': 'Web presence', 'severity': 'info', 'weight': 0,
                          'issue': 'Website blocked automated access (HTTP 403) — '
                                   'site is live but could not be audited.',
                          'recommendation': 'Manually review this site before any outreach.'}],
            'analysis': {'checked_url': website, 'pages_fetched': 0, 'blocked': True},
            'state': '', 'country': ''}


GYM = {'name': 'Iron Gym', 'phone': '+91 98765 43210', 'website': '',
       'address': 'FC Road, Pune', 'rating': 4.5, 'reviews': 88, 'category': 'Gym'}
DENTIST = {'name': 'Smile Dental Care', 'phone': '+91 98765 43211', 'website': '',
           'address': 'Baner Road, Pune', 'rating': 4.7, 'reviews': 51,
           'category': 'Dental clinic'}


class JunkTitleTests(SimpleTestCase):
    """scraper._plausible_company_name — deal/coupon SERP junk is not a name."""

    def test_coupon_promo_offer_title_is_rejected(self):
        self.assertFalse(_plausible_company_name(
            'IndiGo Coupons, Promo code, Offers & Deals', 'indigo.example'))

    def test_each_deal_word_is_rejected(self):
        for title in ('Cleartrip Coupons', 'Amazon Promo Hub', 'Hot Deals India',
                      'Great Offers Daily', 'Voucher Codes UK', 'Big Discount Store',
                      'Cashback World'):
            self.assertFalse(_plausible_company_name(title, 'x.example'), title)

    def test_real_brands_still_pass(self):
        for name in ('IndiGo Airlines', 'DealHub Technologies', 'Cleartrip Travel'):
            self.assertTrue(_plausible_company_name(name, 'x.example'), name)


class CycleHarness(TenantTestCase):
    """One full pipeline cycle with every network touchpoint mocked."""

    def setUp(self):
        s = AppSettings.load()
        s.company_name = 'Shailog Technologies'
        s.company_website = 'shailog.example'
        s.services = ['web design', 'SEO']
        s.target_countries = ''
        s.target_industries = 'dental clinic, gym'
        s.icp_mode = 'buyer'
        s.ai_key = ''   # the Profile AI gate runs keyless in these tests
        s.save()
        self.settings = s

    def _cycle(self, *, maps_places=(), maps_reply=None, maps_ai=True,
               audit=no_site_audit):
        """Run one cycle, return (PipelineRun, the Maps AI mock).

        `maps_reply` is the Maps fit-funnel answer (None with maps_ai=True
        means the AI is up but answers nothing — the unclear case);
        maps_ai=False means the AI is unavailable (demo pass-through)."""
        self.maps_llm = mock.Mock(return_value=maps_reply)
        self.scalelist = mock.Mock(return_value='')
        patches = [
            mock.patch('core.pipeline.search_queries_for_cycle',
                       return_value=[('dentist pune', 'dental clinic')]),
            mock.patch('core.pipeline.expand_queries',
                       side_effect=lambda base, cycle, **kw: list(base)),
            mock.patch('core.pipeline.search_companies', return_value=[]),
            mock.patch('core.pipeline.analyze_website', side_effect=audit),
            mock.patch('core.pipeline.discover_places_with_website', return_value=[]),
            mock.patch('core.pipeline.discover_no_website_places',
                       return_value=list(maps_places)),
            mock.patch('core.pipeline.enrich_leads_via_gmaps', return_value=[]),
            mock.patch('core.pipeline.gmaps_available', return_value=True),
            mock.patch('core.pipeline.llm_available', return_value=False),
            mock.patch('core.pipeline.scalelist_phone_find', self.scalelist),
            mock.patch('core.pipeline.apollo_enrich_domain', return_value={}),
            mock.patch('core.pipeline.apify_maps_available', return_value=False),
            mock.patch('core.maps_funnel.llm_available', return_value=maps_ai),
            mock.patch('core.maps_funnel.llm_complete', self.maps_llm),
            mock.patch('core.pipeline.time.sleep', lambda *_: None),
        ]
        for p in patches:
            p.start()
        try:
            return run_pipeline(triggered_by='test'), self.maps_llm
        finally:
            for p in reversed(patches):   # innermost first, or a mock is left behind
                p.stop()


class NoWebsiteMapsFunnelTests(CycleHarness):
    """Maps NO-website listings are AI-vetted like the with-website ones."""

    def test_fit_place_created_not_fit_skipped(self):
        run, _ = self._cycle(
            maps_places=[GYM, DENTIST],
            maps_reply='1: NOT_FIT - gym, not the target buyer\n'
                       '2: FIT - dental clinic that books patients')
        self.assertFalse(Lead.objects.filter(company='Iron Gym').exists(),
                         'AI said no — the place must not become a lead')
        smile = Lead.objects.filter(company='Smile Dental Care').first()
        self.assertIsNotNone(smile)
        self.assertEqual(smile.score, 95)
        self.assertEqual(smile.source, 'Search · Google Maps · dentist pune')
        self.assertTrue(smile.profiled)   # created as today: profiled the same cycle
        notes = ' | '.join(run.summary['notes'])
        self.assertIn('Maps funnel (no website): 2 listings → 1 FIT, 1 NOT_FIT, '
                      '0 held (AI unanswered)', notes)
        self.assertEqual(run.leads_created, 1)

    def test_the_maps_ai_reads_the_same_goal_as_the_site_funnel(self):
        run, maps_llm = self._cycle(maps_places=[DENTIST],
                                    maps_reply='1: FIT - dental clinic')
        self.assertEqual(maps_llm.call_count, 1)   # with-website funnel had no candidates
        prompt = maps_llm.call_args[0][0]
        self.assertIn('We sell: web design, SEO.', prompt)
        self.assertIn('Our ideal client:', prompt)

    def test_unclear_ai_answer_creates_nothing(self):
        run, _ = self._cycle(maps_places=[GYM, DENTIST],
                             maps_reply=None)   # AI up, no parseable answer
        self.assertFalse(Lead.objects.exists(), 'unvetted places must not be created')
        self.assertEqual(run.leads_created, 0)
        notes = ' | '.join(run.summary['notes'])
        self.assertIn('Maps funnel (no website): 2 listings → 0 FIT, 0 NOT_FIT, '
                      '2 held (AI unanswered)', notes)

    def test_ai_unavailable_keeps_the_demo_pass_through(self):
        run, maps_llm = self._cycle(maps_places=[GYM, DENTIST], maps_ai=False)
        maps_llm.assert_not_called()   # keyless demo mode: no AI call at all
        gym = Lead.objects.get(company='Iron Gym')
        self.assertEqual(gym.score, 95)
        self.assertEqual(gym.source, 'Search · Google Maps · dentist pune')
        self.assertEqual(run.leads_created, 2)


class BlockedSiteHoldTests(CycleHarness):
    """A bot-blocked audit (analysis.blocked) is held unprofiled."""

    def setUp(self):
        super().setUp()
        self.lead = Lead.objects.create(company='Smile Dental Clinic',
                                        industry='dental clinic',
                                        website='smiledental.example')

    def test_blocked_lead_is_held_unprofiled(self):
        run, _ = self._cycle(audit=blocked_audit)
        lead = Lead.objects.get(pk=self.lead.pk)
        self.assertFalse(lead.profiled, 'blocked sites are held, never audited-and-marked')
        self.assertNotIn('profiled_at', lead.analysis or {})
        self.assertTrue(lead.analysis.get('blocked'))
        self.assertEqual(lead.score, 40)               # the audit's findings persist
        self.assertEqual(lead.findings[0]['area'], 'Web presence')
        notes = ' | '.join(run.summary['notes'])
        self.assertIn('Profile held Smile Dental Clinic — site blocked the audit', notes)

    def test_copywright_blocked_exclusion_still_matches(self):
        self._cycle(audit=blocked_audit)
        lead = Lead.objects.get(pk=self.lead.pk)
        blocked = Lead.objects.filter(analysis__blocked=True).values('pk')  # pipeline.py's query
        self.assertIn(lead.pk, [row['pk'] for row in blocked])
        self.assertFalse(EmailDraft.objects.filter(lead=lead).exists())

    def test_held_lead_is_reprofile_pool_not_reprofile_candidate(self):
        self._cycle(audit=blocked_audit)
        lead = Lead.objects.get(pk=self.lead.pk)
        # reprofile touches only profiled=True leads — the held lead is simply
        # re-picked by the profiled=False pool next cycle
        self.assertNotIn(lead.pk, [l.pk for l in reprofile_candidates()])
        self.assertTrue(Lead.objects.filter(profiled=False, pk=lead.pk).exists())
        self.scalelist.assert_not_called()   # held: no paid phone lookup either

    def test_a_normal_lead_still_gets_profiled(self):
        self._cycle(audit=ok_audit)
        lead = Lead.objects.get(pk=self.lead.pk)
        self.assertTrue(lead.profiled)
        self.assertIn('profiled_at', lead.analysis or {})
