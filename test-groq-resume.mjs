import { extractResumeWithGroq } from './src/modules/llm-provider-manager/groq.js';

const testResumeText = `
João Silva
Software Engineer
joao.silva@email.com | (11) 99999-9999 | linkedin.com/in/joaosilva

PROFESSIONAL SUMMARY
Senior Software Engineer with 8+ years of experience building scalable web applications.
Expert in Node.js, TypeScript, React, and cloud infrastructure (AWS, GCP).
Led teams of 5-10 engineers, delivered projects on time and within budget.

EXPERIENCE
TechCorp Inc. | Senior Software Engineer | 2020-01 to Present
- Architected and built microservices platform serving 10M+ requests/day
- Migrated legacy monolith to Kubernetes on AWS EKS
- Mentored 5 junior developers, established code review practices

StartupXYZ | Full Stack Developer | 2018-03 to 2019-12
- Built real-time collaboration features using WebSockets and React
- Implemented CI/CD pipelines reducing deployment time by 80%
- Designed RESTful APIs serving mobile and web clients

EDUCATION
University of São Paulo | Bachelor of Computer Science | 2014-2018
- Focus on Distributed Systems and Software Engineering

SKILLS
Technical: TypeScript (expert), Node.js (expert), React (advanced), AWS (advanced), PostgreSQL (intermediate), Kubernetes (intermediate)
Behavioral: Leadership (advanced), Communication (advanced), Problem Solving (expert)
Languages: Portuguese (native), English (fluent), Spanish (intermediate)
`;

async function test() {
  try {
    console.log('Testing Groq resume interpretation...');
    const result = await extractResumeWithGroq(testResumeText);
    console.log('SUCCESS!');
    console.log('Model:', result.model);
    console.log('Usage:', result.usage);
    console.log('Profile:', JSON.stringify(result.profile, null, 2));
  } catch (error) {
    console.log('ERROR:', error.message);
  }
}

test();