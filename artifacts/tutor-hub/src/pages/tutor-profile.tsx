import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetMyTutorProfile,
  getGetMyTutorProfileQueryKey,
  useUpdateMyTutorProfile,
} from "@workspace/api-client-react";
import { ShieldCheck } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

const BIO_MAX = 600;

/** A tutor's public profile: what families see when choosing or approving a tutor. */
export default function TutorProfilePage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: profile, isLoading } = useGetMyTutorProfile();
  const [grade, setGrade] = useState("");
  const [subjects, setSubjects] = useState("");
  const [bio, setBio] = useState("");

  useEffect(() => {
    if (!profile) return;
    setGrade(profile.grade ?? "");
    setSubjects(profile.subjects ?? "");
    setBio(profile.bio ?? "");
  }, [profile]);

  const save = useUpdateMyTutorProfile({
    mutation: {
      onSuccess: (data) => {
        queryClient.setQueryData(getGetMyTutorProfileQueryKey(), data);
        toast({ title: "Profile saved" });
      },
      onError: () => toast({ title: "Couldn't save your profile", variant: "destructive" }),
    },
  });

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div>
        <h1 className="page-title">Tutor Profile</h1>
        <p className="page-subtitle">
          Families see this when they choose a tutor and when a parent approves you.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl bg-card px-4 py-3 text-sm text-muted-foreground">
        <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0 text-primary" aria-hidden />
        <p>
          Families only see your first name, last initial and photo, plus what you write here. Don't add your
          phone number, email, address or school.
        </p>
      </div>

      <form
        className="bg-card rounded-xl p-5 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ data: { grade, subjects, bio } });
        }}
      >
        <div>
          <label htmlFor="grade" className="text-sm font-medium mb-1.5 block">Grade</label>
          <Input id="grade" value={grade} maxLength={40} placeholder="11th grade" onChange={(e) => setGrade(e.target.value)} disabled={isLoading} />
        </div>
        <div>
          <label htmlFor="subjects" className="text-sm font-medium mb-1.5 block">Subjects you tutor</label>
          <Input
            id="subjects"
            value={subjects}
            maxLength={200}
            placeholder="Pre-algebra, Algebra I, Geometry"
            onChange={(e) => setSubjects(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div>
          <label htmlFor="bio" className="text-sm font-medium mb-1.5 block">About you</label>
          <Textarea
            id="bio"
            value={bio}
            maxLength={BIO_MAX}
            rows={5}
            placeholder="A few sentences about how you teach and why you like math."
            onChange={(e) => setBio(e.target.value)}
            disabled={isLoading}
          />
          <p className="text-xs text-muted-foreground mt-1 text-right">{bio.length}/{BIO_MAX}</p>
        </div>
        <Button type="submit" className="rounded-xl" disabled={isLoading || save.isPending}>
          {save.isPending ? "Saving…" : "Save profile"}
        </Button>
      </form>

      {profile && (
        <section className="space-y-3">
          <h2 className="eyebrow">How families see you</h2>
          <TutorCard
            name={profile.name}
            imageUrl={profile.profileImageUrl}
            grade={grade}
            subjects={subjects}
            bio={bio}
          />
        </section>
      )}
    </div>
  );
}

export function TutorCard({
  name, imageUrl, grade, subjects, bio,
}: {
  name: string;
  imageUrl: string | null;
  grade?: string | null;
  subjects?: string | null;
  bio?: string | null;
}) {
  return (
    <div className="bg-card rounded-xl p-4 flex items-start gap-3">
      <Avatar className="h-12 w-12 shrink-0">
        {imageUrl && <AvatarImage src={imageUrl} alt="" />}
        <AvatarFallback>{name.slice(0, 1)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-[17px]">{name}</p>
        {(grade || subjects) && (
          <p className="text-sm text-muted-foreground">{[grade, subjects].filter(Boolean).join(" · ")}</p>
        )}
        {bio && <p className="text-sm">{bio}</p>}
      </div>
    </div>
  );
}
