import { Upload } from 'tus-js-client';

function TusUploader({ file }) {
    const startUpload = () => {
        const upload = new Upload(file, {
            endpoint: 'http://localhost:1080/files/', // Replace with your Tus server URL
            retryDelays: [0, 1000, 3000, 5000],
            metadata: {
                filename: file.name,
                filetype: file.type,
            },
            onError: (error) => {
                console.error('Upload failed:', error);
            },
            onSuccess: () => {
                console.log('Upload finished:', upload.url);
            },
        });

        upload.start();
    };

    return <button onClick={startUpload}>Upload with Tus</button>;
}

export default TusUploader;
