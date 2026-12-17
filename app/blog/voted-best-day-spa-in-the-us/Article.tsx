"use client";

/**
 * TZR 2027 #1 (John + Emily 12/17/2026). Text only, never TZR's logo or badge (lib/awards.ts).
 * Tracking: the article link and the Book / gift links carry data-track (blog-award-*).
 */

import Image from "next/image";
import Link from "next/link";
import { TZR_2027 } from "@/lib/awards";

export default function VotedBestDaySpaArticle() {
  return (
    <div className="bg-[#F7F4E9] text-black font-vance">
      <div className="sway-article-banner w-full bg-[#113D33] text-white pt-32 pb-20 flex justify-center items-center px-4">
        <h1 className="text-3xl md:text-5xl font-bold text-center max-w-4xl">
          Sway Voted #1 U.S. Day Spa in The Zoe Report&apos;s 2027 Readers&apos; Choice Awards
        </h1>
      </div>

      <div className="sway-article-body max-w-4xl mx-auto px-6 py-16 space-y-10 text-[17px] leading-relaxed">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link href="/blog" className="text-[#113D33] font-semibold hover:underline">
            &larr; Back to Blog
          </Link>
          <span className="bg-[#113D33] text-white px-3 py-1 rounded-full text-xs font-semibold tracking-wide">
            Award
          </span>
          <span className="text-gray-600">December 2026 · By Sway Wellness Team</span>
        </div>

        <Image
          src="/assets/homepage_photo_outside.jpg"
          alt="Sway Wellness Spa on Larimer Square in Denver, Colorado"
          width={900}
          height={500}
          className="rounded-xl w-full object-cover"
          priority
        />

        <p>
          The Zoe Report asked its readers to vote for their favorite day spas in the country, and
          Sway came in at <strong>#1</strong>. The Best U.S. Day Spas of 2027 list is a national top
          ten, with spas in New York, Philadelphia, Chicago, Los Angeles and New Jersey. Sway, on
          Larimer Square in Denver, is at the top of it.
        </p>
        <p>
          <a
            href={TZR_2027.url}
            target="_blank"
            rel="noopener noreferrer"
            data-track="blog-award-article"
            className="underline text-[#113D33] font-semibold"
          >
            Read the full list on The Zoe Report
            <span className="sr-only"> (opens in new tab)</span>
          </a>
          .
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#CFE6D8] rounded-xl p-6 text-center">
            <p className="text-4xl font-bold text-[#113D33]">#1</p>
            <p className="font-semibold mt-1">U.S. Day Spa</p>
            <p className="text-sm text-gray-600 mt-1">The Zoe Report Readers&apos; Choice 2027</p>
          </div>
          <div className="bg-[#CFE6D8] rounded-xl p-6 text-center">
            <p className="text-4xl font-bold text-[#113D33]">#4</p>
            <p className="font-semibold mt-1">Best Day Spa in America</p>
            <p className="text-sm text-gray-600 mt-1">USA Today 10Best 2025 &amp; 2026</p>
          </div>
        </div>

        <h2 id="readers" className="text-2xl font-bold scroll-mt-24">
          Voted by guests
        </h2>
        <p>
          Readers&apos; Choice means nobody bought this and no panel picked it. People who have been to
          Sway voted for it. That matters more to us than any ranking, because it comes from the
          same guests our massage therapists, estheticians and front desk team take care of every day.
        </p>
        <p>
          Thank you to everyone who voted, and to the team on Larimer Square who earned it.
        </p>

        <h2 id="whats-inside" className="text-2xl font-bold scroll-mt-24">
          What&apos;s inside Sway Larimer
        </h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <Link href="/massages" className="underline text-[#113D33] font-semibold">Massage</Link>{" "}
            with a licensed massage therapist: Signature (light to medium pressure), Deep Tissue,
            Salt Stone, Sports, Maternity and Lymphatic Drainage, in 50, 70 or 90 minutes.
          </li>
          <li>
            <Link href="/facials" className="underline text-[#113D33] font-semibold">Facials</Link>{" "}
            from Eminence Organics, plus a dedicated Dr. Dennis Gross Vitamin C facial.
          </li>
          <li>
            The{" "}
            <Link href="/remedy-tech" className="underline text-[#113D33] font-semibold">Remedy Room</Link>
            : a guided 40-minute recovery circuit with a traditional sauna, cold plunge, compression
            therapy and LED light therapy.
          </li>
          <li>
            <Link href="/aescape" className="underline text-[#113D33] font-semibold">Aescape</Link>, the
            AI-powered robot massage, in 15, 30, 45 or 60-minute sessions.
          </li>
        </ul>

        <h2 id="visit" className="text-2xl font-bold scroll-mt-24">
          Come see for yourself
        </h2>
        <p>
          We&apos;re at 1428 Larimer St., Denver, CO 80202. Book online in a minute and please arrive 15
          minutes early. Looking for a gift? Sway gift cards are emailed in minutes and never expire.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/locations/denver-larimer/book/"
            data-track="blog-award-book"
            className="inline-flex items-center justify-center bg-[#113D33] text-white px-7 py-3 text-sm font-semibold rounded-full hover:bg-[#0c2a23] transition"
          >
            Book at Sway Larimer
          </Link>
          <Link
            href="/locations/denver-larimer/gift-cards/"
            data-track="blog-award-gift"
            className="inline-flex items-center justify-center border border-[#113D33] text-[#113D33] px-7 py-3 text-sm font-semibold rounded-full hover:bg-[#113D33]/5 transition"
          >
            Give a gift card
          </Link>
        </div>

        <div className="border-t border-[#d7e2dc] pt-10">
          <h2 className="text-2xl font-bold mb-6">Related</h2>
          <ul className="space-y-2">
            <li>
              <Link href="/blog/best-day-spa-in-america" className="underline text-[#113D33]">
                #4 Best Day Spa in America: Sway&apos;s First Year
              </Link>
            </li>
            <li>
              <Link href="/press" className="underline text-[#113D33]">
                Sway in the press
              </Link>
            </li>
          </ul>
        </div>

        <p className="text-xs text-gray-600 pt-4 border-t border-[#d7e2dc]">
          Permalink: swaywellnessspa.com/blog/voted-best-day-spa-in-the-us
        </p>
      </div>
    </div>
  );
}
